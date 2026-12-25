/**
 * The question asked when the user leaves the form (`leavePrompt`), for
 * each state of the form.
 */
import { t } from '@/i18n';

import { editDraft, editScreenshot, finishSending, type FormState, openForm, startPreparing, startSending } from '../draft';
import { leavePrompt } from '../leavePrompt';
import type { ScreenshotDraft } from '../markup';

const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };
const SHOT: ScreenshotDraft = { image: { uri: 'file:///demo-cache/ImagePicker/1F2E3D4C-demo.jpg', width: 1170, height: 2532 }, marks: [] };
const MERGED = { base64: 'AAAA', source: SHOT };

let counter = 0;
const newReference = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

const withMessage = () => editDraft(openForm(newReference), { message: 'The gauge of the plants did not turn red.' }, newReference);
const withShot = (state: FormState) => editScreenshot(state, SHOT, newReference);

const discardQuestion = (title: string) => ({
  title,
  message: t.feedback.unsavedBody,
  confirmLabel: t.feedback.discard,
  cancelLabel: t.feedback.keepWriting,
  destructive: true,
});

describe('the question when the user leaves the form', () => {
  it('a message: "Discard your message?"', () => {
    expect(leavePrompt(withMessage(), false)).toEqual(discardQuestion(t.feedback.unsavedTitle));
  });

  it('a screenshot only: "Discard your screenshot?"', () => {
    expect(leavePrompt(withShot(openForm(newReference)), false)).toEqual(discardQuestion(t.feedback.unsavedScreenshotTitle));
  });

  it('while the screenshot is prepared: the same question as before Send, nothing has left', () => {
    const preparing = startPreparing(withShot(withMessage()));
    expect(preparing.status).toBe('preparing');
    expect(leavePrompt(preparing, false)).toEqual(discardQuestion(t.feedback.unsavedTitle));
  });

  it('while the message and its screenshot leave: "Leave while it sends?", and the text names the screenshot', () => {
    const sending = startSending(startPreparing(withShot(withMessage())), CONTEXT, MERGED);
    expect(sending.status).toBe('sending');
    expect(leavePrompt(sending, false)).toEqual({
      title: 'Leave while it sends?',
      message: 'Your message and your screenshot are on their way. They can still arrive, and you will not see the reference.',
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      destructive: false,
    });
  });

  it('while a message with no screenshot leaves: "Leave while it sends?", and the text names the message only', () => {
    const sending = startSending(withMessage(), CONTEXT);
    expect(sending.status).toBe('sending');
    expect(leavePrompt(sending, true)).toEqual({
      title: 'Leave while it sends?',
      message: 'Your message is on its way. It can still arrive, and you will not see the reference.',
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      destructive: false,
    });
  });

  it('after "Sent": no question', () => {
    const sent = finishSending(startSending(withMessage(), CONTEXT), 'sent', newReference);
    expect(sent.status).toBe('sent');
    expect(leavePrompt(sent, false)).toBeNull();
    // "Sent" empties the form; set by hand, a text and a screenshot still ask nothing after "Sent".
    const sentWithContent: FormState = { ...withShot(withMessage()), status: 'sent' };
    expect(leavePrompt(sentWithContent, false)).toBeNull();
    expect(leavePrompt(sentWithContent, true)).toBeNull();
  });

  it('an empty form: no question; on the web, the text says "device"', () => {
    expect(leavePrompt(openForm(newReference), false)).toBeNull();
    expect(leavePrompt(withMessage(), true)?.message).toBe(t.feedback.unsavedBodyWeb);
  });
});
