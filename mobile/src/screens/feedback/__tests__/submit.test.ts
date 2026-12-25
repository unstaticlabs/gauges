/**
 * One tap on Send (`createSubmitter`), with a fake merge and a fake send:
 * what the send receives, and what a tap that cannot send does.
 */
import { editDraft, editScreenshot, type FormState, openForm } from '../draft';
import type { ScreenshotDraft } from '../markup';
import type { FeedbackRequest } from '../request';
import type { SendOutcome } from '../send';
import { createSubmitter } from '../submit';

const CONTEXT = { appVersion: '2.0.0', platform: 'android' as const };
const SCREENSHOT: ScreenshotDraft = {
  image: { uri: 'file:///demo-cache/ImagePicker/demo.jpg', width: 1170, height: 2532 },
  marks: [{ kind: 'mask', from: { x: 0.1, y: 0.2 }, to: { x: 0.5, y: 0.3 } }],
};

let counter = 0;
const newReference = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

function fakes() {
  const merge = jest.fn(async (_screenshot: ScreenshotDraft) => ({ base64: 'AAAA' }));
  const send = jest.fn(async (_request: FeedbackRequest, _timeoutMs: number) => 'sent' as const);
  const states: FormState[] = [];
  const submitter = createSubmitter({ context: CONTEXT, merge, send, newReference, onState: (state) => states.push(state), isOpen: () => true });
  return { merge, send, states, submitter };
}

const text = (message: string) => editDraft(openForm(newReference), { message }, newReference);

describe('the time limit of the send, from the tap on Send', () => {
  it('60,000 ms with a screenshot', async () => {
    const { send, submitter } = fakes();
    await submitter.submit(editScreenshot(text('The gauge did not turn red.'), SCREENSHOT, newReference));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe(60_000);
  });

  it('30,000 ms without a screenshot', async () => {
    const { send, submitter } = fakes();
    await submitter.submit(text('The gauge did not turn red.'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toBe(30_000);
  });
});

describe('the copy of the screenshot after the answer (`onSent`)', () => {
  const sendWith = async (outcome: SendOutcome) => {
    const onSent = jest.fn();
    const send = jest.fn(async (_request: FeedbackRequest, _timeoutMs: number) => outcome);
    const submitter = createSubmitter({
      context: CONTEXT,
      merge: async () => ({ base64: 'AAAA' }),
      send,
      newReference,
      onState: () => {},
      isOpen: () => true,
      onSent,
    });
    const done = await submitter.submit(editScreenshot(text('The gauge did not turn red.'), SCREENSHOT, newReference));
    expect(send).toHaveBeenCalledTimes(1);
    return { done, onSent };
  };

  it('"Sent": the form deletes the copy of the screenshot that left', async () => {
    const { done, onSent } = await sendWith('sent');
    expect(done?.status).toBe('sent');
    expect(onSent).toHaveBeenCalledTimes(1);
    expect(onSent).toHaveBeenCalledWith(SCREENSHOT);
  });

  it.each<SendOutcome>(['failed', 'offline', 'rateLimited'])(
    'the send ends with "%s": the screenshot stays in the form, and its copy is kept',
    async (outcome) => {
      const { done, onSent } = await sendWith(outcome);
      expect(done?.status).not.toBe('sent');
      expect(done?.screenshot).toEqual(SCREENSHOT);
      expect(onSent).not.toHaveBeenCalled();
    },
  );
});

describe('a tap that cannot send', () => {
  it('a screenshot and an empty message: no merge, no request, and the form does not change', async () => {
    const { merge, send, states, submitter } = fakes();
    const form = editScreenshot(openForm(newReference), SCREENSHOT, newReference);
    expect(await submitter.submit(form)).toBeNull();
    expect(merge).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(states).toEqual([]);
  });

  it('a screenshot and a message of spaces only: the same', async () => {
    const { merge, send, submitter } = fakes();
    const form = editScreenshot(text('   '), SCREENSHOT, newReference);
    expect(await submitter.submit(form)).toBeNull();
    expect(merge).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
