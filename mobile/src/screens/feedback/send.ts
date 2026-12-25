import { type FeedbackRequest, hasImage } from './request';

/**
 * - `sent`: the endpoint answered "created" (201) or "duplicate" (200) with
 *   our reference.
 * - `rateLimited`: too many messages (429).
 * - `failed`: any other answer, an answer that is not readable, a redirect
 *   (the app never follows it), no sign-in proof, or no answer in time. In a
 *   browser, a redirect is `failed` only when it comes with the CORS headers
 *   of the website; otherwise the browser gives a network error (`offline`).
 * - `offline`: the request got no answer from the network, or the app could
 *   not read the sign-in proof for lack of network.
 */
export type SendOutcome = 'sent' | 'rateLimited' | 'failed' | 'offline';

/** How long a text message may take, from the tap to the answer, in milliseconds. */
export const TEXT_TIMEOUT_MS = 30_000;

/**
 * How long a message with an image may take, in milliseconds: from the
 * read of the sign-in proof to the answer. The merge of the image comes
 * before, with its own limit, and does not count here.
 */
export const IMAGE_TIMEOUT_MS = 60_000;

/** The time limit of a request: 60 seconds with an image, 30 without. */
export const timeoutFor = (request: FeedbackRequest) => (hasImage(request) ? IMAGE_TIMEOUT_MS : TEXT_TIMEOUT_MS);

export interface SendOptions {
  /** The address of the endpoint (`FEEDBACK_URL`). */
  url: string;
  /**
   * Gives the sign-in proof (a Firebase ID token). The proof goes in the
   * header only, and this code never logs or keeps it. A rejection with the
   * code `unavailable` means no network.
   */
  getProof: () => Promise<string>;
  /** Called with the proof before the request leaves, so that the form can update "What leaves your phone". */
  onProof?: (proof: string) => void;
  request: FeedbackRequest;
  /** The `fetch` to use. The app passes the global one; the tests pass the one of Node.js. */
  fetch: typeof fetch;
  timeoutMs?: number;
}

class TimeoutError extends Error {}

const codeOf = (error: unknown) => (typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined);

/**
 * Sends the request one time: it reads the sign-in proof, then makes one
 * POST. The time limit counts both. It never tries again by itself: the
 * user decides, with "Try again".
 */
export async function sendFeedback({
  url,
  getProof,
  onProof,
  request,
  fetch,
  timeoutMs = TEXT_TIMEOUT_MS,
}: SendOptions): Promise<SendOutcome> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError());
    }, timeoutMs);
  });
  // `inTime` handles the rejection; this keeps it from being reported as unhandled.
  deadline.catch(() => undefined);
  const inTime = <T,>(promise: Promise<T>) => Promise.race([promise, deadline]);

  try {
    let proof: string;
    try {
      proof = await inTime(getProof());
    } catch (error) {
      if (error instanceof TimeoutError) return 'failed';
      return codeOf(error) === 'unavailable' ? 'offline' : 'failed';
    }
    onProof?.(proof);

    const response = await inTime(
      fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${proof}`, 'Content-Type': 'application/json' },
        body: request.body,
        // The proof must reach the configured address only: a redirect is not
        // followed. "manual" gives the redirect as the answer (a 3xx code, or
        // an "opaqueredirect" answer in a browser), so that the app tells it
        // from a missing network. "error" would throw the same error as no
        // network in a browser.
        // In a browser, the request goes to another origin, so a preflight
        // (OPTIONS, with no proof) comes first. When the redirect answers the
        // preflight, or comes without the CORS headers that allow the
        // website, the browser gives only a network error: the app then shows
        // "Could not reach Gauges", not "Could not send". In no case does the
        // browser follow the redirect, so the proof never leaves for its
        // target.
        redirect: 'manual',
        credentials: 'omit',
        signal: controller.signal,
      }),
    );
    if (response.redirected || response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      return 'failed';
    }
    if (response.status === 429) return 'rateLimited';
    const expected = response.status === 201 ? 'created' : response.status === 200 ? 'duplicate' : null;
    if (!expected) return 'failed';
    const answer = parseAnswer(await inTime(response.text()));
    return answer?.status === expected && answer.reference === request.reference ? 'sent' : 'failed';
  } catch (error) {
    // The error types differ between the platforms, so the time limit tells
    // a late answer from a missing network.
    return error instanceof TimeoutError || controller.signal.aborted ? 'failed' : 'offline';
  } finally {
    clearTimeout(timer);
  }
}

function parseAnswer(text: string): { status?: unknown; reference?: unknown } | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as { status?: unknown; reference?: unknown }) : null;
  } catch {
    return null;
  }
}
