/**
 * An example feedback service for local tests. It follows the contract of
 * the feedback endpoint that the app calls (see "Feedback" in
 * `mobile/README.md`), and it can play each case that the app must handle.
 *
 *   npm run feedback-server                             # port 8787, mode "created"
 *   npm run feedback-server -- --mode drop-first        # the first answer is lost
 *   npm run feedback-server -- --port 9000 --host 0.0.0.0 --origin http://localhost:8081
 *
 * By default it listens on 127.0.0.1, this computer only. `--host 0.0.0.0`
 * opens it to each device of the network, with no TLS: use it only on a
 * network that you trust, and only with demo accounts.
 *
 * The npm script runs `node scripts/feedback-server.ts`: Node.js runs the
 * TypeScript file as it is.
 *
 * While it runs, type a mode name and press Enter to change the mode.
 *
 * The modes:
 *
 * | Mode | What the server does with a valid request |
 * |---|---|
 * | `created` | Keeps it and answers 201 `created`. The same reference with the same bytes gets 200 `duplicate`; with other bytes, 409 `conflict`. |
 * | `drop-first` | Keeps the first new message, then closes the connection with no answer. Then as `created`. |
 * | `rate-limited` | Answers 429. |
 * | `unavailable` | Answers 503, as a service that is turned off. |
 * | `slow` | Keeps it, and answers only after `slowMs` (35 seconds by default). |
 *
 * The tests in `src/screens/feedback/__tests__/` start it on a free port.
 * It keeps the messages in memory only. It never prints the sign-in proof.
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type ServerMode = 'created' | 'drop-first' | 'rate-limited' | 'unavailable' | 'slow';

export const SERVER_MODES: readonly ServerMode[] = ['created', 'drop-first', 'rate-limited', 'unavailable', 'slow'];

/** The largest body that the endpoint reads, in bytes. */
export const MAX_BODY_BYTES = 2_000_000;

/** One request that reached the server, valid or not. */
export interface ReceivedRequest {
  method: string;
  /** The raw body, as the server received it. */
  body: string;
  /** The value of the `Authorization` header, or `null`. */
  authorization: string | null;
  contentType: string | null;
  /** `true` when the request had a `Cookie` header. */
  cookie: boolean;
  origin: string | null;
  /** The HTTP status of the answer, or `null` when the server sent none. */
  status: number | null;
}

export interface FeedbackServerOptions {
  port?: number;
  host?: string;
  mode?: ServerMode;
  /** How long `slow` waits before it answers, in milliseconds. */
  slowMs?: number;
  /** The value of `Access-Control-Allow-Origin`. */
  allowedOrigin?: string;
  /** Called after each request, for a log. */
  onRequest?: (request: ReceivedRequest) => void;
}

export interface FeedbackServer {
  /** The address of the endpoint, for example `http://127.0.0.1:8787/feedback`. */
  url: string;
  /** Each POST request, in the order of arrival. */
  received: ReceivedRequest[];
  /** The messages that the server kept, by reference. */
  messages: Map<string, { body: string; hash: string }>;
  mode(): ServerMode;
  setMode(mode: ServerMode): void;
  close(): Promise<void>;
}

const KINDS = new Set(['problem', 'idea', 'other']);
const PLATFORMS = new Set(['ios', 'android', 'web']);
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const IMAGE_MAX_BYTES = 1_000_000;

/** The number of characters (code points) of a text. */
const charCount = (text: string) => [...text].length;

const optionalText = (value: unknown, max: number) =>
  value === undefined || (typeof value === 'string' && charCount(value) >= 1 && charCount(value) <= max);

/**
 * Checks a body against the closed list of fields of the contract. Gives
 * the reason of the first problem, or `null` when the body is valid.
 */
export function checkBody(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'The body is not a JSON object.';
  const fields = body as Record<string, unknown>;
  const known = new Set([
    'reference',
    'kind',
    'message',
    'app_version',
    'platform',
    'email',
    'include_account_id',
    'error_text',
    'image_jpeg_base64',
  ]);
  const unknown = Object.keys(fields).filter((key) => !known.has(key));
  if (unknown.length > 0) return `Unknown fields: ${unknown.join(', ')}.`;
  if (typeof fields.reference !== 'string' || !UUID_V4.test(fields.reference)) {
    return 'reference must be a lowercase UUID version 4.';
  }
  if (typeof fields.kind !== 'string' || !KINDS.has(fields.kind)) return 'kind must be problem, idea, or other.';
  if (typeof fields.message !== 'string' || charCount(fields.message) < 1 || charCount(fields.message) > 4000) {
    return 'message must have 1 to 4000 characters.';
  }
  if (typeof fields.app_version !== 'string' || fields.app_version.length === 0) return 'app_version is missing.';
  if (typeof fields.platform !== 'string' || !PLATFORMS.has(fields.platform)) {
    return 'platform must be ios, android, or web.';
  }
  if (!optionalText(fields.email, 254)) return 'email must have 1 to 254 characters.';
  if (fields.include_account_id !== undefined && typeof fields.include_account_id !== 'boolean') {
    return 'include_account_id must be a boolean.';
  }
  if (!optionalText(fields.error_text, 1000)) return 'error_text must have 1 to 1000 characters.';
  if (fields.image_jpeg_base64 !== undefined) {
    if (typeof fields.image_jpeg_base64 !== 'string') return 'image_jpeg_base64 must be a string.';
    if (Buffer.from(fields.image_jpeg_base64, 'base64').length > IMAGE_MAX_BYTES) return 'The image is too large.';
  }
  return null;
}

export function startFeedbackServer(options: FeedbackServerOptions = {}): Promise<FeedbackServer> {
  const { port = 0, host = '127.0.0.1', slowMs = 35_000, allowedOrigin = '*', onRequest } = options;
  let mode: ServerMode = options.mode ?? 'created';
  let dropped = false;
  const received: ReceivedRequest[] = [];
  const messages = new Map<string, { body: string; hash: string }>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const cors = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };

  const server = http.createServer((req, res) => {
    const header = (name: string) => {
      const value = req.headers[name];
      return typeof value === 'string' ? value : null;
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }

    const record: ReceivedRequest = {
      method: req.method ?? '',
      body: '',
      authorization: header('authorization'),
      contentType: header('content-type'),
      cookie: header('cookie') !== null,
      origin: header('origin'),
      status: null,
    };

    const answer = (status: number, json: Record<string, unknown>) => {
      record.status = status;
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
      onRequest?.(record);
    };

    if (req.method !== 'POST') {
      received.push(record);
      answer(405, { status: 'method_not_allowed' });
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      received.push(record);
      if (tooLarge) return answer(413, { status: 'too_large' });
      record.body = Buffer.concat(chunks).toString('utf8');

      if (!record.authorization?.startsWith('Bearer ') || record.authorization.length <= 'Bearer '.length) {
        return answer(401, { status: 'unauthenticated' });
      }
      if (!record.contentType?.toLowerCase().startsWith('application/json')) {
        return answer(415, { status: 'unsupported_media_type' });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(record.body);
      } catch {
        return answer(400, { status: 'invalid' });
      }
      const problem = checkBody(parsed);
      if (problem) return answer(400, { status: 'invalid', reason: problem });

      if (mode === 'unavailable') return answer(503, { status: 'unavailable' });
      if (mode === 'rate-limited') return answer(429, { status: 'rate_limited' });

      const { reference } = parsed as { reference: string };
      const hash = createHash('sha256').update(record.body).digest('hex');
      const kept = messages.get(reference);
      // A reference names one content: the same reference with other bytes is not a second try.
      if (kept && kept.hash !== hash) return answer(409, { status: 'conflict' });
      const known = kept !== undefined;
      if (!known) messages.set(reference, { body: record.body, hash });
      const result = known ? { status: 200, json: { status: 'duplicate', reference } } : { status: 201, json: { status: 'created', reference } };

      if (mode === 'drop-first' && !known && !dropped) {
        // The message is kept, but the answer is lost on the way back.
        dropped = true;
        onRequest?.(record);
        req.socket.destroy();
        return;
      }
      if (mode === 'slow') {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (!res.destroyed) answer(result.status, result.json);
        }, slowMs);
        timers.add(timer);
        return;
      }
      answer(result.status, result.json);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address() as AddressInfo;
      const urlHost = address.family === 'IPv6' ? `[${address.address}]` : address.address;
      resolve({
        url: `http://${urlHost}:${address.port}/feedback`,
        received,
        messages,
        mode: () => mode,
        setMode: (next) => {
          mode = next;
          dropped = false;
        },
        close: () =>
          new Promise<void>((done) => {
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

/** Reads `--name value` from the command line. */
function argument(args: string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function isMode(value: string): value is ServerMode {
  return (SERVER_MODES as readonly string[]).includes(value);
}

async function main(args: string[]) {
  const modeArg = argument(args, 'mode') ?? 'created';
  if (!isMode(modeArg)) {
    console.error(`Unknown mode "${modeArg}". Use one of: ${SERVER_MODES.join(', ')}.`);
    process.exit(1);
  }
  const server = await startFeedbackServer({
    port: Number(argument(args, 'port') ?? 8787),
    host: argument(args, 'host') ?? '127.0.0.1',
    mode: modeArg,
    slowMs: Number(argument(args, 'slow-ms') ?? 35_000),
    allowedOrigin: argument(args, 'origin') ?? '*',
    onRequest: (request) => {
      let summary = '';
      try {
        const body = JSON.parse(request.body) as Record<string, unknown>;
        summary = ` ${String(body.kind)} ${String(body.reference)} fields: ${Object.keys(body).join(', ')}`;
      } catch {
        summary = request.body ? ' (no JSON body)' : '';
      }
      const proof = request.authorization ? 'proof: yes' : 'proof: no';
      const status = request.status === null ? 'no answer' : String(request.status);
      console.log(`${new Date().toISOString()} ${request.method} -> ${status} [${server.mode()}] ${proof}${summary}`);
    },
  });
  console.log(`Example feedback service on ${server.url} (mode: ${server.mode()})`);
  console.log(`Set EXPO_PUBLIC_FEEDBACK_URL=${server.url} for the app.`);
  console.log(`Type a mode and press Enter to change it: ${SERVER_MODES.join(', ')}.`);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (text: string) => {
    const next = text.trim();
    if (!next) return;
    if (isMode(next)) {
      server.setMode(next);
      console.log(`Mode: ${next}`);
    } else {
      console.log(`Unknown mode "${next}". Use one of: ${SERVER_MODES.join(', ')}.`);
    }
  });
}

if (process.argv[1]?.endsWith('feedback-server.ts')) {
  void main(process.argv.slice(2));
}
