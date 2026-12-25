/**
 * Send and the question asked when the user leaves (`createLeaveGate`,
 * `createSubmitter`). On a phone the question does not pause the app, so
 * the preparation of the screenshot can end while it shows; and the screen
 * can stay open a moment after "Discard". The merge is a fake that the test
 * ends when it wants; the form stays open (`isOpen` is `true`) unless the
 * test closes it, so only the answer can stop the send.
 */
import { editDraft, editScreenshot, type FormState, openForm } from '../draft';
import { ImageTooLargeError } from '../imageSize';
import { createLeaveGate } from '../leaveGate';
import type { ScreenshotDraft } from '../markup';
import type { FeedbackRequest } from '../request';
import { createSubmitter } from '../submit';

const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };
const SCREENSHOT: ScreenshotDraft = {
  image: { uri: 'file:///demo-cache/ImagePicker/demo.jpg', width: 1170, height: 2532 },
  marks: [{ kind: 'mask', from: { x: 0.1, y: 0.2 }, to: { x: 0.5, y: 0.3 } }],
};

let counter = 0;
const newReference = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

const withScreenshot = () =>
  editScreenshot(editDraft(openForm(newReference), { message: 'The gauge did not turn red.' }, newReference), SCREENSHOT, newReference);

/** Lets the promises that wait run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness() {
  let endMerge: (result: { base64: string }) => void = () => {};
  let failMerge: (error: Error) => void = () => {};
  const merge = jest.fn(
    (_screenshot: ScreenshotDraft) =>
      new Promise<{ base64: string }>((resolve, reject) => {
        endMerge = resolve;
        failMerge = reject;
      }),
  );
  const send = jest.fn(async (_request: FeedbackRequest, _timeoutMs: number) => 'sent' as const);
  const onSent = jest.fn();
  const states: FormState[] = [];
  const gate = createLeaveGate();
  let open = true;
  const submitter = createSubmitter({
    context: CONTEXT,
    merge,
    send,
    newReference,
    onState: (state) => states.push(state),
    isOpen: () => open,
    onSent,
    leaving: gate.wait,
  });
  const last = () => states[states.length - 1];
  const statuses = () => states.map((state) => state.status);
  return {
    gate,
    submitter,
    merge,
    send,
    onSent,
    states,
    last,
    statuses,
    endMerge: () => endMerge({ base64: 'AAAA' }),
    failMerge: (error: Error) => failMerge(error),
    /** The form closes: the screen went away. */
    close: () => {
      open = false;
    },
  };
}

describe('the question when leaving is open while the screenshot is prepared', () => {
  it('a. the preparation ends while the question shows: nothing is sent, and the form stays "preparing"', async () => {
    const h = harness();
    void h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.endMerge();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.last().status).toBe('preparing');
  });

  it('b. then "Keep writing": one request, with no second tap, up to "Sent"', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.endMerge();
    await settle();
    h.gate.answered(false);
    expect((await done)?.status).toBe('sent');
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(h.onSent).toHaveBeenCalledWith(SCREENSHOT);
  });

  it('c. the preparation ends while the question shows, then "Discard": nothing is ever sent, and the form never shows "sending"', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.endMerge();
    await settle();
    h.gate.answered(true);
    expect(await done).toBeNull();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.statuses()).not.toContain('sending');
  });

  it('d. "Discard" before the end of the preparation, while the form still counts as open: nothing is ever sent', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.gate.answered(true);
    h.endMerge();
    expect(await done).toBeNull();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.statuses()).not.toContain('sending');
  });

  it('e. two questions in a row: the send waits for the answer to the second', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.gate.answered(false);
    h.gate.asked();
    h.endMerge();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    h.gate.answered(false);
    expect((await done)?.status).toBe('sent');
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('f. "too large" while the question shows: nothing is sent; after "Keep writing", the form shows "too large"', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.failMerge(new ImageTooLargeError());
    await settle();
    h.gate.answered(false);
    expect((await done)?.status).toBe('tooLarge');
    expect(h.last().status).toBe('tooLarge');
    expect(h.send).not.toHaveBeenCalled();
  });

  it('g. a second tap on Send while the answer is awaited: one merge and one request', async () => {
    const h = harness();
    const form = withScreenshot();
    const done = h.submitter.submit(form);
    h.gate.asked();
    h.endMerge();
    await settle();
    expect(await h.submitter.submit(form)).toBeNull();
    h.gate.answered(false);
    expect((await done)?.status).toBe('sent');
    expect(h.merge).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('h. with no question: the send goes on as before, one merge and one request', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.endMerge();
    expect((await done)?.status).toBe('sent');
    expect(h.statuses()).toEqual(['preparing', 'sending', 'sent']);
    expect(h.merge).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('i. a second question closes the first with no answer (Android): nothing is sent; then "Discard": nothing is ever sent', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.gate.asked();
    h.gate.answered(false);
    h.endMerge();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.last().status).toBe('preparing');
    h.gate.answered(true);
    expect(await done).toBeNull();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.statuses()).not.toContain('sending');
  });

  it('j. two questions stacked (iPhone): "Keep writing" on one sends nothing; "Keep writing" on the other sends one request, up to "Sent"', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.endMerge();
    await settle();
    h.gate.asked();
    h.gate.answered(false);
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.last().status).toBe('preparing');
    h.gate.answered(false);
    expect((await done)?.status).toBe('sent');
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it('k. the form closes while the answer is awaited, then the box closes with no answer: nothing is sent', async () => {
    const h = harness();
    const done = h.submitter.submit(withScreenshot());
    h.gate.asked();
    h.endMerge();
    await settle();
    h.close();
    h.gate.answered(false);
    expect(await done).toBeNull();
    await settle();
    expect(h.send).not.toHaveBeenCalled();
    expect(h.statuses()).not.toContain('sending');
  });
});

describe('the gate alone', () => {
  it('answers at once with no question, and stays "leaving" after "Discard" or a leave with no question', async () => {
    const gate = createLeaveGate();
    expect(await gate.wait()).toBe(false);
    gate.asked();
    gate.answered(true);
    expect(await gate.wait()).toBe(true);

    const empty = createLeaveGate();
    empty.left();
    expect(await empty.wait()).toBe(true);
  });

  it('an answer with no question open breaks nothing: the next question still holds the send', async () => {
    const gate = createLeaveGate();
    gate.answered(false);
    expect(await gate.wait()).toBe(false);
    gate.asked();
    let resolved: boolean | undefined;
    void gate.wait().then((value) => {
      resolved = value;
    });
    await settle();
    expect(resolved).toBeUndefined();
    gate.answered(false);
    await settle();
    expect(resolved).toBe(false);
  });
});
