/**
 * "Remove the screenshot" under "too large", and "Remove" in the field: when
 * the button shows, and what one removal does to the form.
 */
import {
  canSend,
  editDraft,
  editScreenshot,
  failPreparing,
  type FormState,
  openForm,
  showsRemoveUnderStatus,
  startPreparing,
} from '../draft';
import type { ScreenshotDraft } from '../markup';
import { askToRemoveScreenshot, removeScreenshot, type ScreenshotRemoval } from '../removeScreenshot';
import { guessProof } from '../proof';
import { buildFeedbackRequest, leavesYourPhone } from '../request';

const uuid = () => crypto.randomUUID();
const CONTEXT = { appVersion: '2.0.0', platform: 'web' as const };
const MESSAGE = 'The gauge of the plants did not turn red.';

const SCREENSHOT: ScreenshotDraft = {
  image: { uri: 'blob:http://localhost:8081/demo-screenshot', width: 1170, height: 2532 },
  marks: [{ kind: 'mask', from: { x: 0.1, y: 0.2 }, to: { x: 0.5, y: 0.3 } }],
};

function formWithScreenshot(message = MESSAGE): FormState {
  return editScreenshot(editDraft(openForm(uuid), { message }, uuid), SCREENSHOT, uuid);
}

/** The form after a tap on Send whose merge gave a file too large at each try. */
const tooLarge = (message = MESSAGE) => failPreparing(startPreparing(formWithScreenshot(message)), true);

/** A removal on a form in memory, as the feedback form runs it: `change` goes through `editScreenshot`. */
function removalOf(start: FormState, answer: boolean) {
  let state = start;
  const discard = jest.fn(async (_draft: ScreenshotDraft) => true);
  const confirm = jest.fn(async () => answer);
  const removal: ScreenshotRemoval = { confirm, discard, change: (next) => (state = editScreenshot(state, next, uuid)) };
  return { removal, discard, confirm, state: () => state };
}

describe('when "Remove the screenshot" shows under the status', () => {
  it('shows after "too large", with the screenshot in the form', () => {
    expect(showsRemoveUnderStatus(tooLarge())).toBe(true);
    // Typing keeps "too large", and the button.
    expect(showsRemoveUnderStatus(editDraft(tooLarge(), { message: `${MESSAGE} Thanks.` }, uuid))).toBe(true);
  });

  it('does not show after "Could not prepare your screenshot", nor elsewhere', () => {
    expect(showsRemoveUnderStatus(failPreparing(startPreparing(formWithScreenshot()), false))).toBe(false);
    expect(showsRemoveUnderStatus(formWithScreenshot())).toBe(false);
    expect(showsRemoveUnderStatus(startPreparing(formWithScreenshot()))).toBe(false);
    expect(showsRemoveUnderStatus(openForm(uuid))).toBe(false);
    for (const status of ['failed', 'offline', 'rateLimited'] as const) {
      expect(showsRemoveUnderStatus({ ...formWithScreenshot(), status })).toBe(false);
    }
  });

  it('goes with the screenshot: other marks, or no screenshot, end "too large"', () => {
    const otherMarks = editScreenshot(tooLarge(), { ...SCREENSHOT, marks: [] }, uuid);
    expect(showsRemoveUnderStatus(otherMarks)).toBe(false);
    expect(showsRemoveUnderStatus(editScreenshot(tooLarge(), null, uuid))).toBe(false);
  });
});

describe('one removal, from "too large"', () => {
  it('with a message: the form can send, without the screenshot, and its copy is deleted once', async () => {
    const run = removalOf(tooLarge(), true);
    expect(canSend(run.state())).toBe(false);

    expect(await askToRemoveScreenshot(run.state().screenshot, run.removal)).toBe(true);

    expect(run.confirm).toHaveBeenCalledTimes(1);
    expect(run.discard).toHaveBeenCalledTimes(1);
    expect(run.discard).toHaveBeenCalledWith(SCREENSHOT);
    const after = run.state();
    expect(after.screenshot).toBeNull();
    expect(after.status).toBe('editing');
    expect(showsRemoveUnderStatus(after)).toBe(false);
    expect(canSend(after)).toBe(true);
    // The line of the screenshot leaves the list "What leaves your phone".
    const request = buildFeedbackRequest(after.draft, CONTEXT, after.reference);
    expect(leavesYourPhone(request, guessProof(null), after.screenshot !== null).map((item) => item.key)).not.toContain('screenshot');
  });

  it('without a message: the screenshot goes, "too large" goes, and Send waits for a message', async () => {
    // "Too large" with a message, then the message erased: the form stays "too large".
    const start = editDraft(tooLarge(), { message: '' }, uuid);
    expect(start.status).toBe('tooLarge');
    expect(showsRemoveUnderStatus(start)).toBe(true);
    const run = removalOf(start, true);

    expect(await askToRemoveScreenshot(run.state().screenshot, run.removal)).toBe(true);
    const after = run.state();
    expect(after.screenshot).toBeNull();
    expect(after.status).toBe('editing');
    expect(showsRemoveUnderStatus(after)).toBe(false);
    expect(run.discard).toHaveBeenCalledTimes(1);
    expect(canSend(after)).toBe(false);
    expect(canSend(editDraft(after, { message: MESSAGE }, uuid))).toBe(true);
  });

  it('"Cancel" in the question changes nothing and deletes nothing', async () => {
    const start = tooLarge();
    const run = removalOf(start, false);
    expect(await askToRemoveScreenshot(start.screenshot, run.removal)).toBe(false);
    expect(run.state()).toBe(start);
    expect(run.discard).not.toHaveBeenCalled();
    expect(showsRemoveUnderStatus(run.state())).toBe(true);
  });

  it('asks nothing when no screenshot is in the form', async () => {
    const run = removalOf(openForm(uuid), true);
    expect(await askToRemoveScreenshot(null, run.removal)).toBe(false);
    expect(run.confirm).not.toHaveBeenCalled();
    expect(run.discard).not.toHaveBeenCalled();
  });
});

describe('removal without the question', () => {
  it('is the same removal: the mark-up screen asked already', () => {
    const run = removalOf(tooLarge(), true);
    const onDiscard = jest.fn();
    removeScreenshot(SCREENSHOT, { ...run.removal, onDiscard });
    expect(run.confirm).not.toHaveBeenCalled();
    expect(run.discard).toHaveBeenCalledTimes(1);
    expect(run.state().screenshot).toBeNull();
    expect(canSend(run.state())).toBe(true);
  });

  it('gives the answer of the delete to `onDiscard`', async () => {
    const onDiscard = jest.fn();
    const removal: ScreenshotRemoval = { confirm: async () => true, discard: async () => false, change: jest.fn(), onDiscard };
    removeScreenshot(SCREENSHOT, removal);
    await Promise.resolve();
    await Promise.resolve();
    expect(onDiscard).toHaveBeenCalledWith(false);
  });
});
