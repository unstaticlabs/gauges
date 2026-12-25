import { t } from '@/i18n';

import {
  editDraft,
  editScreenshot,
  failPreparing,
  finishSending,
  type FormState,
  MAX_UNCONFIRMED_IMAGES,
  needsMerge,
  openForm,
  startPreparing,
  startSending,
} from '../draft';
import type { Mark, ScreenshotDraft } from '../markup';
import type { ProofContents } from '../proof';
import { leavesYourPhone, type RequestImage } from '../request';

const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };
const PROOF: ProofContents = {
  source: 'token',
  logins: [],
  emails: [],
  unknownEmail: false,
  name: false,
  picture: false,
  accounts: [],
};

let counter = 0;
const newReference = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

const mask = (x: number): Mark => ({ kind: 'mask', from: { x, y: 0.1 }, to: { x: x + 0.2, y: 0.3 } });
const shot = (uri: string, marks: Mark[] = [mask(0.1)]): ScreenshotDraft => ({ image: { uri, width: 1170, height: 2532 }, marks });

/** A fake merge: another file at each call, so that a new merge would show. */
let merges = 0;
const merge = (screenshot: ScreenshotDraft): RequestImage => {
  merges += 1;
  return { base64: Buffer.from(`file ${merges}`).toString('base64'), source: screenshot };
};

/** One send that gets no answer, as the form runs it: merge if needed, send, "Could not reach Gauges". */
function failedSend(state: FormState): FormState {
  const preparing = needsMerge(state) ? startPreparing(state) : state;
  const sending = startSending(preparing, CONTEXT, needsMerge(state) ? merge(state.screenshot!) : undefined);
  expect(sending.status).toBe('sending');
  return finishSending(sending, 'offline', newReference);
}

const withMessage = (state: FormState, message: string) => editDraft(state, { message }, newReference);
const imageRequests = (state: FormState) => state.unconfirmed.filter((request) => request.screenshot);

beforeEach(() => {
  merges = 0;
});

describe('same content, same reference, same bytes', () => {
  it('back to the same message after a failed send: the kept request, with no new merge', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'The list did not scroll.'), shot('file:///a.jpg'), newReference);
    const failed = failedSend(form);
    expect(merges).toBe(1);

    const changed = withMessage(failed, 'The list did not scroll!');
    expect(changed.reference).not.toBe(form.reference);
    expect(changed.prepared).toBeNull();

    const back = withMessage(changed, 'The list did not scroll.');
    expect(back.reference).toBe(form.reference);
    expect(back.prepared).toBe(failed.prepared);
    const again = startSending(back, CONTEXT);
    expect(again.prepared?.body).toBe(failed.prepared?.body);
    expect(merges).toBe(1);
  });

  it('other marks: a new reference; the same marks again: the kept request comes back', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'The list did not scroll.'), shot('file:///a.jpg'), newReference);
    const failed = failedSend(form);

    const marked = editScreenshot(failed, shot('file:///a.jpg', [mask(0.1), mask(0.5)]), newReference);
    expect(marked.reference).not.toBe(form.reference);
    expect(marked.prepared).toBeNull();
    expect(needsMerge(marked)).toBe(true);

    // "Undo" in the mark-up screen gives the same marks, in a new array.
    const undone = editScreenshot(marked, shot('file:///a.jpg', [mask(0.1)]), newReference);
    expect(undone.reference).toBe(form.reference);
    expect(undone.prepared).toBe(failed.prepared);
    expect(needsMerge(undone)).toBe(false);
  });

  it('the same text with no screenshot, or with another image, is another content', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'The list did not scroll.'), shot('file:///a.jpg'), newReference);
    const failed = failedSend(form);
    // "Remove" drops the request of the image: it cannot come back.
    const removed = editScreenshot(failed, null, newReference);
    expect(removed.reference).not.toBe(form.reference);
    const other = editScreenshot(failed, shot('file:///b.jpg'), newReference);
    expect(other.reference).not.toBe(form.reference);
  });

  it('nothing changes while the merge runs, or while the request runs', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'The list did not scroll.'), shot('file:///a.jpg'), newReference);
    const preparing = startPreparing(form);
    expect(preparing.status).toBe('preparing');
    expect(editDraft(preparing, { message: 'Other' }, newReference)).toBe(preparing);
    expect(editScreenshot(preparing, null, newReference)).toBe(preparing);
    const sending = startSending(preparing, CONTEXT, merge(form.screenshot!));
    expect(editScreenshot(sending, null, newReference)).toBe(sending);
  });

  it('a merged file of another screenshot is refused', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'Text.'), shot('file:///a.jpg'), newReference);
    const preparing = startPreparing(form);
    expect(startSending(preparing, CONTEXT)).toBe(preparing);
    expect(startSending(preparing, CONTEXT, merge(shot('file:///b.jpg')))).toBe(preparing);
  });

  it('a failed merge keeps nothing', () => {
    const form = editScreenshot(withMessage(openForm(newReference), 'Text.'), shot('file:///a.jpg'), newReference);
    const failed = failPreparing(startPreparing(form), false);
    expect(failed.status).toBe('prepareFailed');
    expect(failed.prepared).toBeNull();
    expect(failed.unconfirmed).toEqual([]);
  });
});

describe('the memory of the kept requests', () => {
  it(`keeps at most ${MAX_UNCONFIRMED_IMAGES} requests with an image: the oldest goes`, () => {
    let state = editScreenshot(openForm(newReference), shot('file:///a.jpg'), newReference);
    const references: string[] = [];
    for (const message of ['One', 'Two', 'Three', 'Four']) {
      state = withMessage(state, message);
      references.push(state.reference);
      state = failedSend(state);
    }
    expect(imageRequests(state).map((request) => request.reference)).toEqual(references.slice(1));
    // The oldest content comes back with a new reference: its request is gone.
    expect(withMessage(state, 'One').reference).not.toBe(references[0]);
    expect(withMessage(state, 'Two').reference).toBe(references[1]);
  });

  it('"Remove" drops the requests of the image; the requests with no image stay', () => {
    let state = withMessage(openForm(newReference), 'Text only');
    state = failedSend(state);
    const textOnly = state.unconfirmed[0];
    state = editScreenshot(state, shot('file:///a.jpg'), newReference);
    state = failedSend(withMessage(state, 'With an image'));
    state = failedSend(withMessage(state, 'With an image, again'));
    expect(imageRequests(state)).toHaveLength(2);

    const removed = editScreenshot(state, null, newReference);
    expect(removed.unconfirmed).toEqual([textOnly]);
  });

  it('another image in its place drops the requests of the first image', () => {
    let state = editScreenshot(withMessage(openForm(newReference), 'Text'), shot('file:///a.jpg'), newReference);
    state = failedSend(state);
    const replaced = editScreenshot(state, shot('file:///b.jpg'), newReference);
    expect(replaced.unconfirmed).toEqual([]);
  });

  it('"Sent" drops the other kept requests of its image; the requests with no image stay', () => {
    let state = withMessage(openForm(newReference), 'Text only');
    state = failedSend(state);
    const textOnly = state.unconfirmed[0];
    state = editScreenshot(state, shot('file:///a.jpg'), newReference);
    state = failedSend(withMessage(state, 'With an image'));
    expect(imageRequests(state)).toHaveLength(1);

    const sending = startSending(startPreparing(withMessage(state, 'With an image, again')), CONTEXT, merge(state.screenshot!));
    expect(sending.status).toBe('sending');
    expect(imageRequests(sending)).toHaveLength(2);
    const sent = finishSending(sending, 'sent', newReference);
    expect(sent.status).toBe('sent');
    expect(imageRequests(sent)).toEqual([]);
    expect(sent.unconfirmed).toEqual([textOnly]);
  });

  it('requests with no image are not limited', () => {
    let state = openForm(newReference);
    for (const message of ['One', 'Two', 'Three', 'Four', 'Five']) state = failedSend(withMessage(state, message));
    expect(state.unconfirmed).toHaveLength(5);
  });
});

describe('"What leaves your phone" with a screenshot', () => {
  const form = editScreenshot(withMessage(openForm(newReference), 'Text.'), shot('file:///a.jpg'), newReference);

  it('a request with an image has the line of the screenshot, second, and each field of the body has a line', () => {
    const sending = startSending(startPreparing(form), CONTEXT, merge(form.screenshot!));
    const request = sending.prepared!;
    const items = leavesYourPhone(request, PROOF);
    expect(items[1]).toEqual({ key: 'screenshot', fields: ['image_jpeg_base64'], text: t.feedback.item.screenshot });
    const named = new Set(items.flatMap((item) => item.fields));
    expect(Object.keys(JSON.parse(request.body)).sort()).toEqual([...named].sort());
  });

  it('a request with no image has no line of the screenshot', () => {
    const request = startSending(withMessage(openForm(newReference), 'Text.'), CONTEXT).prepared!;
    expect(leavesYourPhone(request, PROOF).some((item) => item.key === 'screenshot')).toBe(false);
  });

  it('the line shows as soon as a screenshot is in the form, before the merge', () => {
    const items = leavesYourPhone(startSending(withMessage(openForm(newReference), 'Text.'), CONTEXT).prepared!, PROOF, true);
    expect(items[1].key).toBe('screenshot');
  });
});
