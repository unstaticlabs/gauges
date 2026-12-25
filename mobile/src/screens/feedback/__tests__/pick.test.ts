/**
 * One tap on "Add a screenshot", without React (`createPicker`). On an
 * iPhone, the photo picker closes first and makes the copy of the image
 * after, so the image can reach the form late: while a send runs, after
 * "Sent", or after the form closed. On the web, some browsers never say
 * that the file dialog closed with no file: there, the next press or key on
 * the page ends the wait. The pick is a fake whose answer the test gives
 * when it wants, or never.
 */
import { canSend, editDraft, finishSending, type FormState, openForm, startSending, takeScreenshot } from '../draft';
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

const OTHER: PickedImage = { uri: 'blob:http://localhost:8081/5a6b7c8d-demo', width: 1280, height: 800 };

/**
 * Picks that the test ends: with an image, with a cancel (`null`), or with
 * an error. Each call of `pick` is one more pick; `resolve` and `reject`
 * answer the last one, `answer(n)` answers pick number `n` (from 0).
 */
function deferredPick() {
  const answers: { resolve: (image: PickedImage | null) => void; reject: (error: Error) => void }[] = [];
  const pick = jest.fn(
    () =>
      new Promise<PickedImage | null>((resolve, reject) => {
        answers.push({ resolve, reject });
      }),
  );
  const last = () => answers[answers.length - 1];
  return {
    pick,
    resolve: (image: PickedImage | null) => last().resolve(image),
    reject: (error: Error) => last().reject(error),
    answer: (n: number) => answers[n],
  };
}

/** The page of the web, as the picker sees it: the test presses or types when it wants (`act`). */
function fakePage() {
  const listeners = new Set<() => void>();
  const watch = jest.fn((onAction: () => void) => {
    listeners.add(onAction);
    return () => void listeners.delete(onAction);
  });
  const act = () => {
    for (const onAction of [...listeners]) onAction();
  };
  return { watch, act, listening: () => listeners.size };
}

/**
 * A form held as the screen holds it: one current state, a list of the
 * states written, and open or closed. With `web`, the page can end the wait.
 */
function harness(start: FormState, { web = false } = {}) {
  const form = { current: start, open: true, written: [] as FormState[] };
  const deferred = deferredPick();
  const page = fakePage();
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
    watch: web ? page.watch : undefined,
  });
  return { form, picker, discard, page, ...deferred };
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

  it('the tap resolves only once the copy is deleted', async () => {
    const { picker, resolve, discard, form } = harness(withMessage());
    let deleted!: () => void;
    discard.mockImplementation(() => new Promise<boolean>((done) => (deleted = () => done(true))));
    let result: string | null | undefined;
    void picker.add().then((value) => (result = value));
    form.open = false;
    resolve(IMAGE);
    await settle();
    expect(discard).toHaveBeenCalledTimes(1);
    // The delete has not ended: the tap waits for it.
    expect(result).toBeUndefined();
    deleted();
    await settle();
    expect(result).toBe('refused');
  });

  it('an image refused while the form still waits for it ends the wait', async () => {
    const { form, picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    // The form cannot take an image: a screenshot is in it, and it still waits for this pick.
    form.current = { ...takeScreenshot({ ...form.current, picking: false }, { image: OTHER, marks: [] }, newReference)!, picking: true };

    resolve(IMAGE);
    expect(await added).toBe('refused');
    expect(form.current.screenshot?.image).toBe(OTHER);
    expect(form.current.picking).toBe(false);
    expect(canSend(form.current)).toBe(true);
    expect(discard).toHaveBeenCalledWith(IMAGE);
  });

  it('an image that the form takes keeps its copy', async () => {
    const { picker, resolve, discard } = harness(withMessage());
    const added = picker.add();
    resolve(IMAGE);
    expect(await added).toBe('taken');
    expect(discard).not.toHaveBeenCalled();
  });
});

describe('typing during the wait', () => {
  it('on a phone, typing during the wait keeps Send off: the image then comes with the new text', async () => {
    const { form, picker, resolve } = harness(withMessage());
    const added = picker.add();

    form.current = editDraft(form.current, { message: 'The gauge of the plants stays green.' }, newReference);
    form.current = editDraft(form.current, { email: 'demo@example.com' }, newReference);
    form.current = editDraft(form.current, { kind: 'idea' }, newReference);
    expect(form.current.picking).toBe(true);
    expect(canSend(form.current)).toBe(false);

    const merge = jest.fn(async () => ({ base64: 'AAAA' }));
    const send = jest.fn(async () => 'sent' as const);
    const submitter = createSubmitter({ context: CONTEXT, merge, send, newReference, onState: jest.fn(), isOpen: () => true });
    expect(await submitter.submit(form.current)).toBeNull();
    expect(merge).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    resolve(IMAGE);
    expect(await added).toBe('taken');
    expect(form.current.screenshot?.image).toBe(IMAGE);
    expect(form.current.draft).toMatchObject({ message: 'The gauge of the plants stays green.', email: 'demo@example.com', kind: 'idea' });
    expect(canSend(form.current)).toBe(true);
  });
});

describe('on the web, a press or a key on the page ends the wait', () => {
  it('a pick that never answers: after a press or a key, Send works, and a new pick can start', async () => {
    const { form, picker, pick, page } = harness(withMessage(), { web: true });
    void picker.add();
    expect(canSend(form.current)).toBe(false);
    expect(page.listening()).toBe(1);

    page.act();
    expect(form.current.picking).toBe(false);
    expect(canSend(form.current)).toBe(true);
    expect(page.listening()).toBe(0);

    void picker.add();
    expect(pick).toHaveBeenCalledTimes(2);
    expect(form.current.picking).toBe(true);
  });

  it('the image that comes after the end of the wait goes in the form when it is free', async () => {
    const { form, picker, resolve, discard, page } = harness(withMessage(), { web: true });
    const added = picker.add();
    page.act();
    expect(canSend(form.current)).toBe(true);

    resolve(IMAGE);
    expect(await added).toBe('taken');
    expect(form.current.screenshot).toEqual({ image: IMAGE, marks: [] });
    expect(form.current.picking).toBe(false);
    expect(discard).not.toHaveBeenCalled();
  });

  it('the image that comes after the end of the wait is refused while a send runs, and its copy goes', async () => {
    const { form, picker, resolve, discard, page } = harness(withMessage(), { web: true });
    const added = picker.add();
    page.act();
    const sending = startSending(form.current, CONTEXT);
    expect(sending.status).toBe('sending');
    form.current = sending;

    resolve(IMAGE);
    expect(await added).toBe('refused');
    expect(form.current).toBe(sending);
    expect(discard).toHaveBeenCalledWith(IMAGE);
  });

  it('the listening stops at the answer of the picker: a press after it changes nothing', async () => {
    const { form, picker, resolve, page } = harness(withMessage(), { web: true });
    const added = picker.add();
    resolve(null);
    expect(await added).toBe('canceled');
    expect(page.listening()).toBe(0);
    const written = form.written.length;
    page.act();
    expect(form.written).toHaveLength(written);
  });

  it('on a phone, nothing listens: the wait ends at the answer of the picker only', async () => {
    const { form, picker, page, resolve } = harness(withMessage());
    const added = picker.add();
    expect(page.watch).not.toHaveBeenCalled();
    page.act();
    expect(form.current.picking).toBe(true);
    resolve(IMAGE);
    expect(await added).toBe('taken');
  });
});

describe('two picks: the image of any pick goes in the form when it can, the wait is the one of the last pick', () => {
  /** A first pick with no answer, its wait ended by a press, then a second pick. */
  async function twoPicks() {
    const h = harness(withMessage(), { web: true });
    const first = h.picker.add();
    h.page.act();
    const second = h.picker.add();
    expect(h.pick).toHaveBeenCalledTimes(2);
    expect(h.form.current.picking).toBe(true);
    return { ...h, first, second };
  }

  it('the image of the first pick goes in the form; the image of the second is then refused and goes', async () => {
    const { form, first, second, answer, discard } = await twoPicks();

    answer(0).resolve(IMAGE);
    expect(await first).toBe('taken');
    expect(form.current.screenshot).toEqual({ image: IMAGE, marks: [] });
    expect(form.current.picking).toBe(false);
    expect(discard).not.toHaveBeenCalled();

    answer(1).resolve(OTHER);
    expect(await second).toBe('refused');
    expect(discard).toHaveBeenCalledWith(OTHER);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(form.current.screenshot).toEqual({ image: IMAGE, marks: [] });
    expect(form.current.picking).toBe(false);
  });

  it('the image of the first pick goes in the form; a cancel of the second then changes nothing', async () => {
    const { form, first, second, answer, discard } = await twoPicks();

    answer(0).resolve(IMAGE);
    expect(await first).toBe('taken');
    const taken = form.current;

    answer(1).resolve(null);
    expect(await second).toBe('canceled');
    expect(form.current).toBe(taken);
    expect(discard).not.toHaveBeenCalled();
  });

  it('the image of the second pick goes in the form; the image of the first is then refused and goes', async () => {
    const { form, first, second, answer, discard } = await twoPicks();

    answer(1).resolve(OTHER);
    expect(await second).toBe('taken');
    expect(form.current.screenshot).toEqual({ image: OTHER, marks: [] });

    answer(0).resolve(IMAGE);
    expect(await first).toBe('refused');
    expect(discard).toHaveBeenCalledWith(IMAGE);
    expect(form.current.screenshot).toEqual({ image: OTHER, marks: [] });
    expect(form.current.picking).toBe(false);
  });

  it('the image of the first pick is refused while a send runs, and the wait of the second goes on', async () => {
    const { form, first, answer, discard } = await twoPicks();
    // The form cannot take an image (a send runs); the wait still belongs to the second pick.
    const busy = { ...startSending(withMessage(), CONTEXT), picking: true };
    form.current = busy;

    answer(0).resolve(IMAGE);
    expect(await first).toBe('refused');
    expect(discard).toHaveBeenCalledWith(IMAGE);
    expect(form.current).toBe(busy);
  });

  it('a cancel or an error of the first pick does not end the wait of the second', async () => {
    const { form, first, answer } = await twoPicks();
    answer(0).reject(new Error('Not an image'));
    expect(await first).toBe('canceled');
    expect(form.current.picking).toBe(true);

    const again = await twoPicks();
    again.answer(0).resolve(null);
    expect(await again.first).toBe('canceled');
    expect(again.form.current.picking).toBe(true);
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
