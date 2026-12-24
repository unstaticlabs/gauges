/**
 * @jest-environment ./src/screens/feedback/__testSupport__/nodeFetchEnvironment.js
 *
 * A send with a screenshot, as one tap on Send runs it (`createSubmitter`),
 * against the real local example service (`scripts/feedback-server.ts`).
 * Nothing mocks the network. The merge is a fake: it gives another file at
 * each call, as a new merge of the same marks may do on a phone.
 */
import { type FeedbackServer, MAX_BODY_BYTES, startFeedbackServer } from '../../../../scripts/feedback-server';
import { canSend, editDraft, editScreenshot, type FormState, openForm } from '../draft';
import { ImageTooLargeError, MAX_IMAGE_BYTES } from '../imageSize';
import type { ScreenshotDraft } from '../markup';
import { MergeBusyError, MergeCancelledError, MergeTimeoutError } from '../mergeGuards';
import { buildFeedbackRequest, MESSAGE_MAX_LENGTH } from '../request';
import { sendFeedback } from '../send';
import { createSubmitter } from '../submit';

declare const nodeFetch: typeof fetch;

const CONTEXT = { appVersion: '2.0.0', platform: 'web' as const };
const uuid = () => crypto.randomUUID();

const SCREENSHOT: ScreenshotDraft = {
  image: { uri: 'blob:http://localhost:8081/demo-screenshot', width: 1170, height: 2532 },
  marks: [{ kind: 'mask', from: { x: 0.1, y: 0.2 }, to: { x: 0.5, y: 0.3 } }],
};

let server: FeedbackServer;

beforeEach(async () => {
  server = await startFeedbackServer();
});

afterEach(async () => {
  await server.close();
});

/** A fake merge: a new file at each call, of `bytes` bytes. It counts its calls. */
function fakeMerger(bytes = 2_000) {
  const files: Buffer[] = [];
  const merge = jest.fn(async (_screenshot: ScreenshotDraft) => {
    const file = Buffer.from(crypto.getRandomValues(new Uint8Array(bytes)));
    files.push(file);
    return { base64: file.toString('base64') };
  });
  return { merge, files };
}

/** A form with a message and the screenshot, as the user leaves it before Send. */
function formWithScreenshot(message = 'The gauge of the plants did not turn red.'): FormState {
  return editScreenshot(editDraft(openForm(uuid), { message }, uuid), SCREENSHOT, uuid);
}

function submitter(merge: (screenshot: ScreenshotDraft) => Promise<{ base64: string }>, states: FormState[] = [], onSent?: jest.Mock) {
  return createSubmitter({
    context: CONTEXT,
    merge,
    send: (request, timeoutMs) => sendFeedback({ url: server.url, getProof: async () => 'demo-sign-in-proof', request, fetch: nodeFetch, timeoutMs }),
    newReference: uuid,
    onState: (state) => states.push(state),
    isOpen: () => true,
    onSent,
  });
}

const imageOf = (body: string) => Buffer.from(JSON.parse(body).image_jpeg_base64 as string, 'base64');

describe('the same file, byte for byte (done when)', () => {
  it('a lost answer, then "Try again": two identical bodies, the image of the first merge, one merge, and "Sent"', async () => {
    server.setMode('drop-first');
    const { merge, files } = fakeMerger();
    const states: FormState[] = [];
    const onSent = jest.fn();
    const send = submitter(merge, states, onSent);

    const first = await send.submit(formWithScreenshot());
    expect(first?.status).toBe('offline');
    expect(first?.screenshot).toBe(SCREENSHOT);
    expect(states.map((state) => state.status)).toEqual(['preparing', 'sending', 'offline']);

    const second = await send.submit(first!);
    expect(second?.status).toBe('sent');

    expect(merge).toHaveBeenCalledTimes(1);
    expect(server.received).toHaveLength(2);
    expect(Buffer.from(server.received[1].body)).toEqual(Buffer.from(server.received[0].body));
    expect(imageOf(server.received[1].body)).toEqual(files[0]);
    expect(server.received.map((r) => r.status)).toEqual([null, 200]);
    expect(server.messages.size).toBe(1);
    // "Sent": the screenshot leaves the form, and its copy goes.
    expect(second?.screenshot).toBeNull();
    expect(onSent).toHaveBeenCalledWith(SCREENSHOT);
  });

  it('a double tap gives one merge and one request', async () => {
    const { merge } = fakeMerger();
    const send = submitter(merge);
    const form = formWithScreenshot();
    const [first, second] = await Promise.all([send.submit(form), send.submit(form)]);
    expect(first?.status).toBe('sent');
    expect(second).toBeNull();
    expect(merge).toHaveBeenCalledTimes(1);
    expect(server.received).toHaveLength(1);
  });

  it('a message with no screenshot merges nothing and sends no image', async () => {
    const { merge } = fakeMerger();
    const done = await submitter(merge).submit(editDraft(openForm(uuid), { message: 'Only text.' }, uuid));
    expect(done?.status).toBe('sent');
    expect(merge).not.toHaveBeenCalled();
    expect(JSON.parse(server.received[0].body)).not.toHaveProperty('image_jpeg_base64');
  });
});

describe('a failed merge sends nothing and keeps nothing', () => {
  it.each([
    ['the time limit', new MergeTimeoutError()],
    ['the screen closed', new MergeCancelledError()],
    ['a merge refused', new MergeBusyError()],
    ['another error', new Error('Could not load the image')],
  ])('%s: "Could not prepare", Send on again, the draft and the screenshot stay', async (_name, error) => {
    const states: FormState[] = [];
    const form = formWithScreenshot();
    const done = await submitter(async () => Promise.reject(error), states).submit(form);
    expect(done?.status).toBe('prepareFailed');
    expect(server.received).toHaveLength(0);
    expect(done?.unconfirmed).toEqual([]);
    expect(done?.prepared).toBeNull();
    expect(done?.draft).toEqual(form.draft);
    expect(done?.screenshot).toBe(SCREENSHOT);
    expect(done?.reference).toBe(form.reference);
    expect(canSend(done!)).toBe(true);
    expect(states.map((state) => state.status)).toEqual(['preparing', 'prepareFailed']);
  });

  it('too large: nothing leaves, and Send stays off until the screenshot changes', async () => {
    const done = await submitter(async () => Promise.reject(new ImageTooLargeError())).submit(formWithScreenshot());
    expect(done?.status).toBe('tooLarge');
    expect(server.received).toHaveLength(0);
    expect(done?.unconfirmed).toEqual([]);
    expect(canSend(done!)).toBe(false);

    // Typing in the message or the email keeps Send off, and keeps the text of the error.
    const typed = editDraft(editDraft(done!, { message: 'Another message.' }, uuid), { email: 'demo@example.com' }, uuid);
    expect(typed.status).toBe('tooLarge');
    expect(canSend(typed)).toBe(false);

    // New marks, "Remove", or another image: Send comes back.
    const marked = editScreenshot(typed, { ...SCREENSHOT, marks: [] }, uuid);
    expect(canSend(marked)).toBe(true);
    const removed = editScreenshot(typed, null, uuid);
    expect(canSend(removed)).toBe(true);
    const other = editScreenshot(typed, { ...SCREENSHOT, image: { ...SCREENSHOT.image, uri: 'blob:http://localhost:8081/other' } }, uuid);
    expect(canSend(other)).toBe(true);
  });

  it('a merge that ends after the form closed sends nothing', async () => {
    const { merge } = fakeMerger();
    const send = createSubmitter({
      context: CONTEXT,
      merge,
      send: async () => 'sent',
      newReference: uuid,
      onState: () => undefined,
      isOpen: () => false,
    });
    expect(await send.submit(formWithScreenshot())).toBeNull();
    expect(server.received).toHaveLength(0);
  });
});

describe('the size of the body', () => {
  it('the largest body is 2,000,000 bytes or less, and the service accepts it', async () => {
    // The image at its limit, and the message, the email, and the other fields at their heaviest in JSON:
    // a control character is written as \u0001, six bytes for one character.
    const image = Buffer.alloc(MAX_IMAGE_BYTES, 0xff).toString('base64');
    const draft = {
      kind: 'other' as const,
      message: '\u0001'.repeat(MESSAGE_MAX_LENGTH),
      email: `${'\u0001'.repeat(240)}@example.com`,
      includeSupportCode: true,
    };
    const request = buildFeedbackRequest(draft, { appVersion: '2.0.0', platform: 'android' }, uuid(), { base64: image, source: SCREENSHOT });
    expect(Buffer.byteLength(request.body, 'utf8')).toBeLessThanOrEqual(MAX_BODY_BYTES);
    const outcome = await sendFeedback({ url: server.url, getProof: async () => 'demo-sign-in-proof', request, fetch: nodeFetch, timeoutMs: 60_000 });
    expect(server.received.map((r) => r.status)).toEqual([201]);
    expect(outcome).toBe('sent');
  });
});
