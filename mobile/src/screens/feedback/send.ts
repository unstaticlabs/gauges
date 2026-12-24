import type { FeedbackRequest } from './request';

/**
 * - `sent`: the endpoint answered "created" (201) or "duplicate" (200) with
 *   our reference.
 * - `rateLimited`: too many messages (429).
 * - `failed`: any other answer, an answer that is not readable, a redirect,
 *   or no answer in time.
 * - `offline`: the request got no answer from the network.
 */
export type SendOutcome = 'sent' | 'rateLimited' | 'failed' | 'offline';

/** How long a text message waits for the answer, in milliseconds. */
export const TEXT_TIMEOUT_MS = 30_000;

export interface SendOptions {
  /** The address of the endpoint (`FEEDBACK_URL`). */
  url: string;
  /** The sign-in proof (a Firebase ID token). It goes in the header only, and the code never logs or keeps it. */
  proof: string;
  request: FeedbackRequest;
  /** The `fetch` to use. The app passes the global one; the tests pass the one of Node.js. */
  fetch: typeof fetch;
  timeoutMs?: number;
}

/**
 * Sends the request one time. It never tries again by itself: the user
 * decides, with "Try again".
 */
export async function sendFeedback({ url, proof, request, fetch, timeoutMs = TEXT_TIMEOUT_MS }: SendOptions): Promise<SendOutcome> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${proof}`, 'Content-Type': 'application/json' },
      body: request.body,
      // The proof must reach the configured address only.
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (response.redirected) return 'failed';
    if (response.status === 429) return 'rateLimited';
    const expected = response.status === 201 ? 'created' : response.status === 200 ? 'duplicate' : null;
    if (!expected) return 'failed';
    const answer = parseAnswer(await response.text());
    return answer?.status === expected && answer.reference === request.reference ? 'sent' : 'failed';
  } catch {
    // The error types differ between the platforms, so the timer tells a
    // late answer from a missing network.
    return timedOut ? 'failed' : 'offline';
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
