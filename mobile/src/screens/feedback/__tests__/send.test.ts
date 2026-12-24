/**
 * @jest-environment ./src/screens/feedback/__testSupport__/nodeFetchEnvironment.js
 *
 * These tests send real HTTP requests to a real local server: the example
 * feedback service in `scripts/feedback-server.ts`. Nothing mocks the
 * network.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { type FeedbackServer, startFeedbackServer } from '../../../../scripts/feedback-server';
import { editDraft, finishSending, type FormState, openForm, startSending } from '../draft';
import { buildFeedbackRequest, type FeedbackRequest } from '../request';
import { sendFeedback } from '../send';

declare const nodeFetch: typeof fetch;

const PROOF = 'demo-sign-in-proof';
const CONTEXT = { appVersion: '2.0.0', platform: 'web' as const };
const uuid = () => crypto.randomUUID();

let server: FeedbackServer;

beforeEach(async () => {
  server = await startFeedbackServer({ slowMs: 2_000 });
});

afterEach(async () => {
  await server.close();
});

function request(reference = uuid()): FeedbackRequest {
  return buildFeedbackRequest(
    { kind: 'problem', message: 'The gauge of the plants did not turn red.', email: '', includeSupportCode: true },
    CONTEXT,
    reference,
  );
}

const send = (req: FeedbackRequest, url = server.url, timeoutMs = 30_000) =>
  sendFeedback({ url, getProof: async () => PROOF, request: req, fetch: nodeFetch, timeoutMs });

/** One attempt as the form runs it: prepare, send, and read the answer. */
async function attempt(form: FormState, url = server.url): Promise<FormState> {
  const sending = startSending(form, CONTEXT);
  const outcome = await send(sending.prepared!, url);
  return finishSending(sending, outcome, uuid);
}

/** A server that gives one fixed answer, for the cases the example service does not play. */
async function fixedServer(handler: http.RequestListener): Promise<{ url: string; close: () => Promise<void> }> {
  const other = http.createServer(handler);
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', () => resolve()));
  const { port } = other.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/feedback`,
    close: () =>
      new Promise((resolve) => {
        other.closeAllConnections();
        other.close(() => resolve());
      }),
  };
}

describe('a lost answer, then "Try again" (AC3)', () => {
  it('the server gets the same reference and the same bytes twice, and the form ends on "Sent"', async () => {
    server.setMode('drop-first');
    const form = editDraft(openForm(uuid), { message: 'The reminder came at the wrong time.' }, uuid);

    const first = await attempt(form);
    expect(first.status).toBe('offline');
    expect(first.draft).toEqual(form.draft);

    const second = await attempt(first);
    expect(second.status).toBe('sent');
    expect(second.sentReference).toBe(form.reference);

    expect(server.received).toHaveLength(2);
    expect(server.received[1].body).toBe(server.received[0].body);
    expect(JSON.parse(server.received[0].body).reference).toBe(form.reference);
    expect(server.received.map((r) => r.status)).toEqual([null, 200]);
    // The service kept one message.
    expect(server.messages.size).toBe(1);
  });
});

describe('each answer leads to its outcome (AC4)', () => {
  it('created: sent', async () => {
    const req = request();
    expect(await send(req)).toBe('sent');
    expect(server.received.map((r) => r.status)).toEqual([201]);
  });

  it('duplicate with the same reference: sent', async () => {
    const req = request();
    await send(req);
    expect(await send(req)).toBe('sent');
    expect(server.received.map((r) => r.status)).toEqual([201, 200]);
  });

  it('too many messages: rateLimited', async () => {
    server.setMode('rate-limited');
    expect(await send(request())).toBe('rateLimited');
  });

  it('unavailable: failed', async () => {
    server.setMode('unavailable');
    expect(await send(request())).toBe('failed');
  });

  it('no answer in time: failed, and the next try is a duplicate', async () => {
    server.setMode('slow');
    const req = request();
    expect(await send(req, server.url, 300)).toBe('failed');
    server.setMode('created');
    expect(await send(req)).toBe('sent');
    expect(server.messages.size).toBe(1);
  });

  it('no network: offline', async () => {
    const closed = await fixedServer(() => undefined);
    await closed.close();
    expect(await send(request(), closed.url)).toBe('offline');
  });

  it('a request that the service refuses: failed', async () => {
    const bad = { ...request(), body: '{"reference":"not-a-uuid"}' };
    expect(await send(bad)).toBe('failed');
    expect(server.received.map((r) => r.status)).toEqual([400]);
  });

  it.each([
    ['created with another reference', 201, () => JSON.stringify({ status: 'created', reference: uuid() })],
    ['duplicate with another reference', 200, () => JSON.stringify({ status: 'duplicate', reference: uuid() })],
    ['created with code 200', 200, (ref: string) => JSON.stringify({ status: 'created', reference: ref })],
    ['an answer that is not JSON', 201, () => '<html>Hello</html>'],
    ['an empty answer', 201, () => ''],
    ['another code', 500, (ref: string) => JSON.stringify({ status: 'created', reference: ref })],
  ])('%s: failed, never sent', async (_name, status, answer) => {
    const req = request();
    const other = await fixedServer((_req, res) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(answer(req.reference));
    });
    try {
      expect(await send(req, other.url)).toBe('failed');
    } finally {
      await other.close();
    }
  });
});

describe('the request: one POST, the proof to the configured address only', () => {
  it('is one POST with the sign-in proof and JSON', async () => {
    const req = request();
    await send(req);
    expect(server.received).toHaveLength(1);
    const [received] = server.received;
    expect(received.method).toBe('POST');
    expect(received.authorization).toBe(`Bearer ${PROOF}`);
    expect(received.contentType).toBe('application/json');
    expect(received.cookie).toBe(false);
    expect(received.body).toBe(req.body);
  });

  it('asks the platform to send no cookie and to follow no redirect', async () => {
    const inits: RequestInit[] = [];
    const recording: typeof fetch = (input, init) => {
      if (init) inits.push(init);
      return nodeFetch(input, init);
    };
    await sendFeedback({ url: server.url, getProof: async () => PROOF, request: request(), fetch: recording });
    expect(inits).toHaveLength(1);
    expect(inits[0]).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'manual' });
  });

  it.each([301, 302, 307, 308])('treats a redirect (%i) as a failure, and does not follow it', async (status) => {
    const target = await startFeedbackServer();
    const redirect = await fixedServer((_req, res) => {
      res.writeHead(status, { Location: target.url });
      res.end();
    });
    try {
      expect(await send(request(), redirect.url)).toBe('failed');
      expect(target.received).toHaveLength(0);
    } finally {
      await redirect.close();
      await target.close();
    }
  });

  it.each(['unavailable', 'rate-limited'] as const)('never retries by itself (%s)', async (mode) => {
    server.setMode(mode);
    await send(request());
    server.setMode('created');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(server.received).toHaveLength(1);
  });

  it('the example service refuses the same reference with other content', async () => {
    const req = request();
    expect(await send(req)).toBe('sent');
    const other = { ...req, body: req.body.replace('did not turn red', 'turned red too early') };
    expect(await send(other)).toBe('failed');
    expect(server.received.map((r) => r.status)).toEqual([201, 409]);
  });
});

describe('the sign-in proof, between the tap and the request', () => {
  const sendWith = (getProof: () => Promise<string>, timeoutMs = 30_000, onProof?: (proof: string) => void) =>
    sendFeedback({ url: server.url, getProof, onProof, request: request(), fetch: nodeFetch, timeoutMs });

  it('no network to read the proof: offline, and nothing leaves', async () => {
    const outcome = await sendWith(() => Promise.reject(Object.assign(new Error('network'), { code: 'unavailable' })));
    expect(outcome).toBe('offline');
    expect(server.received).toHaveLength(0);
  });

  it('no signed-in user: failed, and nothing leaves', async () => {
    const outcome = await sendWith(() => Promise.reject(Object.assign(new Error('signed out'), { code: 'unauthenticated' })));
    expect(outcome).toBe('failed');
    expect(server.received).toHaveLength(0);
  });

  it('a proof that never comes counts in the time limit: failed, and nothing leaves', async () => {
    const outcome = await sendWith(() => new Promise<string>(() => undefined), 300);
    expect(outcome).toBe('failed');
    expect(server.received).toHaveLength(0);
  });

  it('hands the proof to the form before the request leaves', async () => {
    const seen: number[] = [];
    await sendWith(async () => PROOF, 30_000, (proof) => {
      expect(proof).toBe(PROOF);
      seen.push(server.received.length);
    });
    expect(seen).toEqual([0]);
    expect(server.received).toHaveLength(1);
  });
});
