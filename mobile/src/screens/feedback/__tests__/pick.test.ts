/**
 * One tap on "Add a screenshot", without React (`createPicker`). On an
 * iPhone, the photo picker closes first and makes the copy of the image
 * after, so the image can reach the form late: while a send runs, after
 * "Sent", or after the form closed. The pick is a fake whose answer the
 * test gives when it wants.
 */
import { canSend, editDraft, finishSending, type FormState, openForm, startSending } from '../draft';
import { createPicker } from '../pick';
import type { PickedImage } from '../pickImage';
import { createSubmitter } from '../submit';

const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };
const IMAGE: PickedImage = { uri: 'file:///demo-cache/ImagePicker/1F2E3D4C-demo.jpg', width: 1170, height: 2532 };

let counter = 0;
const newReference = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
};

/** A pick that the test ends: with an image, with a cancel (`null`), or with an error. */
function deferredPick() {
  let resolve!: (image: PickedImage | null) => void;
  let reject!: (error: Error) => void;
  const pick = jest.fn(
    () =>
      new Promise<PickedImage | null>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  return { pick, resolve: (image: PickedImage | null) => resolve(image), reject: (error: Error) => reject(error) };
}

/** A form held as the screen holds it: one current state, a list of the states written, and open or closed. */
function harness(start: FormState) {
  const form = { current: start, open: true, written: [] as FormState[] };
  const deferred = deferredPick();
  const discard = jest.fn(async (_image: PickedImage) => true);
  const picker = createPicker({
    pick: deferred.pick,
    read: () => form.current,
    write: (state) => {
      form.current = state;
      form.written.push(state);
    },
    isOpen: () => form.open,
    discard,
    newReference,
  });
  return { form, picker, discard, ...deferred };
}

const withMessage = () => editDraft(openForm(newReference), { message: 'The gauge of the plants did not turn red.' }, newReference);

/** Lets the promises that wait run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('a pick in progress', () => {
  it('Send cannot start from the tap on "Add a screenshot" until the image is in the form', async () => {
    const { form, picker, resolve } = harness(withMessage());
    expect(canSend(form.current)).toBe(true);

    const added = picker.add();
    expect(form.current.picking).toBe(true);
    expect(canSend(form.current)).toBe(false);

    // A tap on Send while the image is on its way does nothing: no merge, no request.
    const merge = jest.fn(async () => ({ base64: 'AAAA' }));
    const send = jest.fn(async () => 'sent' as const);
    const submitter = createSubmitter({ context: CONTEXT, merge, send, newReference, onState: jest.fn(), isOpen: () => true });
    expect(await submitter.submit(form.current)).toBeNull();
    expect(merge).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    resolve(IMAGE);
    expect(await added).toBe('taken');
    expect(form.current.picking).toBe(false);
    expect(form.current.screenshot).toEqual({ image: IMAGE, marks: [] });
    expect(canSend(form.current)).toBe(true);
  });

  it('a cancel gives Send back, and changes nothing else', async () => {
    const start = withMessage();
    const { form, picker, resolve, discard } = harness(start);
    const added = picker.add();
    expect(canSend(form.current)).toBe(false);
    resolve(null);
    expect(await added).toBe('canceled');
    expect(form.current).toEqual(start);
    expect(canSend(form.current)).toBe(true);
    expect(discard).not.toHaveBeenCalled();
  });

  it('a failed pick gives Send back, and the error reaches the field', async () => {
    const start = withMessage();
    const { form, picker, reject } = harness(start);
    const added = picker.add();
    expect(canSend(form.current)).toBe(false);
    reject(new Error('Not an image'));
    await expect(added).rejects.toThrow('Not an image');
    expect(form.current).toEqual(start);
    expect(canSend(form.current)).toBe(true);
  });

  it('a second tap while a pick runs does nothing: one picker, one image', async () => {
    const { picker, pick, resolve } = harness(withMessage());
    const first = picker.add();
    expect(await picker.add()).toBeNull();
    expect(pick).toHaveBeenCalledTimes(1);
    resolve(IMAGE);
    expect(await first).toBe('taken');
  });
});

describe('an image that the form cannot take: nothing changes, and its copy goes at once', () => {
  it('a send runs', async () => {
    const { form, picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    // However the send started, it runs when the image arrives.
    const sending = startSending({ ...form.current, picking: false }, CONTEXT);
    expect(sending.status).toBe('sending');
    form.current = sending;
    form.written.length = 0;

    resolve(IMAGE);
    expect(await added).toBe('refused');
    expect(form.current.status).toBe('sending');
    expect(form.current.screenshot).toBeNull();
    expect(form.current.prepared).toBe(sending.prepared);
    expect(form.written.every((state) => state.screenshot === null)).toBe(true);
    expect(discard).toHaveBeenCalledWith(IMAGE);
  });

  it('the message is sent: "Sent" and its reference stay', async () => {
    const { form, picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    const sending = startSending({ ...form.current, picking: false }, CONTEXT);
    const sent = finishSending(sending, 'sent', newReference);
    expect(sent.status).toBe('sent');
    form.current = sent;

    resolve(IMAGE);
    expect(await added).toBe('refused');
    expect(form.current.status).toBe('sent');
    expect(form.current.sentReference).toBe(sending.reference);
    expect(form.current.screenshot).toBeNull();
    expect(discard).toHaveBeenCalledWith(IMAGE);
  });

  it('the form closed', async () => {
    const { form, picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    const before = form.written.length;
    form.open = false;

    resolve(IMAGE);
    expect(await added).toBe('refused');
    // A closed form takes no new state at all.
    expect(form.written).toHaveLength(before);
    expect(discard).toHaveBeenCalledWith(IMAGE);
  });

  it('the copy is deleted before the tap resolves', async () => {
    const { picker, resolve, discard, form } = harness(withMessage());
    const added = picker.add();
    form.open = false;
    resolve(IMAGE);
    await settle();
    expect(discard).toHaveBeenCalledTimes(1);
    expect(await added).toBe('refused');
  });

  it('an image that the form takes keeps its copy', async () => {
    const { picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    resolve(IMAGE);
    expect(await added).toBe('taken');
    expect(discard).not.toHaveBeenCalled();
  });
});

describe('when "Add a screenshot" cannot start', () => {
  it('while a send runs, after "Sent", or with a screenshot already in the form', async () => {
    const sending = startSending(withMessage(), CONTEXT);
    const sent = finishSending(sending, 'sent', newReference);
    for (const start of [sending, sent]) {
      const { picker, pick, form } = harness(start);
      expect(await picker.add()).toBeNull();
      expect(pick).not.toHaveBeenCalled();
      expect(form.current).toBe(start);
    }
    const { picker, resolve, form, pick } = harness(withMessage());
    const added = picker.add();
    resolve(IMAGE);
    await added;
    expect(await picker.add()).toBeNull();
    expect(pick).toHaveBeenCalledTimes(1);
    expect(form.current.screenshot?.image).toBe(IMAGE);
  });
});
