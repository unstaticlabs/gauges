/**
 * The time limits of a send, on a fake clock: 30 seconds for a text, 60
 * with an image, both from the read of the sign-in proof to the answer.
 */
import type { ScreenshotDraft } from '../markup';
import { buildFeedbackRequest, type FeedbackRequest } from '../request';
import { IMAGE_TIMEOUT_MS, sendFeedback, type SendOutcome, TEXT_TIMEOUT_MS, timeoutFor } from '../send';

const REFERENCE = '0b6f3a52-6f0e-4c71-9a3e-1d2c3b4a5f60';
const CONTEXT = { appVersion: '2.0.0', platform: 'android' as const };
const DRAFT = { kind: 'problem' as const, message: 'The list did not scroll.', email: '', includeSupportCode: false };
const SCREENSHOT: ScreenshotDraft = { image: { uri: 'file:///demo.jpg', width: 100, height: 200 }, marks: [] };

const text = () => buildFeedbackRequest(DRAFT, CONTEXT, REFERENCE);
const withImage = () => buildFeedbackRequest(DRAFT, CONTEXT, REFERENCE, { base64: 'AAAA', source: SCREENSHOT });

const later = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

/** A fetch whose "created" answer comes after `ms`; it stops when the app aborts. */
function slowFetch(ms: number): typeof fetch {
  return ((_url: string, init: RequestInit) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => resolve({ status: 201, redirected: false, type: 'basic', text: async () => JSON.stringify({ status: 'created', reference: REFERENCE }) }),
        ms,
      );
      init.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    })) as unknown as typeof fetch;
}

async function run(request: FeedbackRequest, answerMs: number, proofMs = 0): Promise<SendOutcome> {
  const outcome = sendFeedback({
    url: 'https://feedback.example.com/feedback',
    getProof: () => later(proofMs, 'demo-sign-in-proof'),
    request,
    fetch: slowFetch(answerMs),
    timeoutMs: timeoutFor(request),
  });
  await jest.advanceTimersByTimeAsync(proofMs + answerMs + 1_000);
  return outcome;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('the time limits', () => {
  it('30 seconds for a text, 60 with an image', () => {
    expect(timeoutFor(text())).toBe(TEXT_TIMEOUT_MS);
    expect(TEXT_TIMEOUT_MS).toBe(30_000);
    expect(timeoutFor(withImage())).toBe(IMAGE_TIMEOUT_MS);
    expect(IMAGE_TIMEOUT_MS).toBe(60_000);
  });

  it('an answer after 45 seconds: "Could not send" for a text, "Sent" for an image', async () => {
    await expect(run(text(), 45_000)).resolves.toBe('failed');
    await expect(run(withImage(), 45_000)).resolves.toBe('sent');
  });

  it('the 60 seconds count the read of the sign-in proof', async () => {
    // 20 seconds for the proof, then 45 for the answer: 65 seconds in all.
    await expect(run(withImage(), 45_000, 20_000)).resolves.toBe('failed');
    await expect(run(withImage(), 35_000, 20_000)).resolves.toBe('sent');
  });
});
