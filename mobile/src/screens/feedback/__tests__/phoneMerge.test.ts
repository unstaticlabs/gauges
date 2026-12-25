import { type ScreenshotDraft, type Size, toPixelMarks, toScreenMarks } from '../markup';
import { MergeBusyError, MergeCancelledError, MergeTimeoutError, SNAPSHOT_TIMEOUT_MS, SnapshotSizeError } from '../mergeGuards';
import { createPhoneMerge, type SnapshotJob, snapshotShapes } from '../phoneMerge';

const DRAFT: ScreenshotDraft = { image: { uri: 'file:///demo.jpg', width: 740, height: 1600 }, marks: [] };

/** The state of a promise, read without waiting for it. */
function watch<T>(promise: Promise<T>) {
  const state: { settled: boolean; value?: T; error?: unknown } = { settled: false };
  promise.then(
    (value) => {
      state.settled = true;
      state.value = value;
    },
    (error: unknown) => {
      state.settled = true;
      state.error = error;
    },
  );
  return state;
}

/** Lets the promise callbacks run. */
const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

/**
 * The merge with a fake screen. As in `mergeImage.tsx`, a job has a view
 * only while it is shown: its image loads, and its snapshot is taken, only
 * if its view is still mounted. The snapshot waits for `frames()` first, as
 * the hook waits for two frames.
 */
function setup(options: { measured?: (requested: Size, key: number) => Size } = {}) {
  let shown: SnapshotJob | null = null;
  let openFrames: () => void = () => undefined;
  let frames = Promise.resolve();
  const sizes = new Map<string, Size>();
  const snapshots: number[] = [];
  const phone = createPhoneMerge({
    show: (job) => {
      shown = job;
    },
    snapshot: async (job) => {
      snapshots.push(job.key);
      await frames;
      if (shown?.key !== job.key) throw new MergeCancelledError();
      const base64 = `snapshot-${job.key}`;
      sizes.set(base64, options.measured ? options.measured(job.size, job.key) : job.size);
      return base64;
    },
    measure: async (base64) => sizes.get(base64) ?? { width: 0, height: 0 },
  });
  return {
    phone,
    shown: () => shown,
    /** The keys of the jobs whose snapshot was asked for, in order. */
    snapshots: () => snapshots,
    /** The image of the shown view loads. A view that is not mounted loads nothing. */
    load: () => (shown ? phone.loaded(shown.key) : Promise.resolve()),
    holdFrames: () => {
      frames = new Promise<void>((resolve) => (openFrames = resolve));
    },
    openFrames: () => openFrames(),
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('createPhoneMerge', () => {
  it('keeps the running merge when it refuses a second one before the image loads', async () => {
    const screen = setup();
    const first = screen.phone.merge(DRAFT);
    await flush();
    expect(screen.shown()?.key).toBe(1);

    await expect(screen.phone.merge(DRAFT)).rejects.toBeInstanceOf(MergeBusyError);
    await flush();
    // The view of the first merge is still mounted: its image can load.
    expect(screen.shown()?.key).toBe(1);

    void screen.load();
    await flush();
    jest.advanceTimersByTime(SNAPSHOT_TIMEOUT_MS);
    await expect(first).resolves.toMatchObject({ width: 740, height: 1600, base64: 'snapshot-1' });
    expect(screen.shown()).toBeNull();
  });

  it('keeps the running merge when it refuses a second one between the load and the snapshot', async () => {
    const screen = setup();
    const first = screen.phone.merge(DRAFT);
    await flush();
    screen.holdFrames();
    void screen.load();
    await flush();

    await expect(screen.phone.merge(DRAFT)).rejects.toBeInstanceOf(MergeBusyError);
    await flush();
    screen.openFrames();
    await flush();

    await expect(first).resolves.toMatchObject({ width: 740, height: 1600, base64: 'snapshot-1' });
  });

  it('runs the next merge, with its own view, once the first one is over', async () => {
    const screen = setup();
    const first = screen.phone.merge(DRAFT);
    await flush();
    void screen.load();
    await expect(first).resolves.toMatchObject({ base64: 'snapshot-1' });

    const second = screen.phone.merge(DRAFT);
    await flush();
    expect(screen.shown()?.key).toBe(2);
    void screen.load();
    await expect(second).resolves.toMatchObject({ base64: 'snapshot-2' });
  });

  it('fails the running merge when the screen closes, and ignores its late snapshot', async () => {
    const screen = setup();
    const first = screen.phone.merge(DRAFT);
    await flush();
    screen.holdFrames();
    void screen.load();
    await flush();

    screen.phone.close();
    screen.openFrames();
    await expect(first).rejects.toBeInstanceOf(MergeCancelledError);
  });

  describe('when the snapshot never comes', () => {
    it.each([
      ['the image never loads', (_screen: ReturnType<typeof setup>) => undefined],
      [
        'the snapshot never answers',
        (screen: ReturnType<typeof setup>) => {
          screen.holdFrames();
          void screen.load();
        },
      ],
    ])('fails with MergeTimeoutError after the time limit when %s, removes the view, and accepts a new merge', async (_case, stall) => {
      const screen = setup();
      const first = watch(screen.phone.merge(DRAFT));
      await flush();
      expect(screen.shown()?.key).toBe(1);
      stall(screen);
      await flush();

      jest.advanceTimersByTime(SNAPSHOT_TIMEOUT_MS - 1);
      await flush();
      expect(first.settled).toBe(false);

      jest.advanceTimersByTime(1);
      await flush();
      expect(first.settled).toBe(true);
      expect(first.error).toBeInstanceOf(MergeTimeoutError);
      expect(screen.shown()).toBeNull();

      // A late snapshot of the first merge changes nothing.
      screen.openFrames();
      await flush();

      const second = screen.phone.merge(DRAFT);
      await flush();
      expect(screen.shown()?.key).toBe(2);
      void screen.load();
      await expect(second).resolves.toMatchObject({ width: 740, height: 1600, base64: 'snapshot-2' });
      expect(screen.shown()).toBeNull();
    });
  });

  describe('when the snapshot is not exactly the size asked for', () => {
    it.each([
      ['one pixel too wide', (size: Size) => ({ width: size.width + 1, height: size.height })],
      ['one pixel too high', (size: Size) => ({ width: size.width, height: size.height + 1 })],
      ['one pixel too narrow', (size: Size) => ({ width: size.width - 1, height: size.height })],
    ])('fails with SnapshotSizeError when it is %s, removes the view, and accepts a new merge', async (_case, offByOne) => {
      // Only the snapshot of the first merge is off.
      const screen = setup({ measured: (size, key) => (key === 1 ? offByOne(size) : size) });
      const first = screen.phone.merge(DRAFT);
      await flush();
      void screen.load();
      await expect(first).rejects.toBeInstanceOf(SnapshotSizeError);
      expect(screen.shown()).toBeNull();

      const second = screen.phone.merge(DRAFT);
      await flush();
      expect(screen.shown()?.key).toBe(2);
      void screen.load();
      await expect(second).resolves.toMatchObject({ width: 740, height: 1600, base64: 'snapshot-2' });
    });
  });

  describe('the key of the view', () => {
    it('fails the running merge at once when its own image cannot load, and only then', async () => {
      const screen = setup();
      const first = watch(screen.phone.merge(DRAFT));
      await flush();
      const error = new Error('Could not load the image');

      // The image of another view cannot load: the running merge goes on.
      screen.phone.failed(2, new Error('Another view'));
      screen.phone.failed(0, new Error('Another view'));
      await flush();
      expect(first.settled).toBe(false);

      // Its own image cannot load: the merge fails at once, before the time limit.
      screen.phone.failed(1, error);
      await flush();
      expect(first.settled).toBe(true);
      expect(first.error).toBe(error);
      expect(screen.snapshots()).toEqual([]);
      expect(screen.shown()).toBeNull();
    });

    it('takes no snapshot when the image of another view loads', async () => {
      const screen = setup();
      const first = watch(screen.phone.merge(DRAFT));
      await flush();

      await screen.phone.loaded(2);
      await screen.phone.loaded(0);
      await flush();
      expect(screen.snapshots()).toEqual([]);
      expect(first.settled).toBe(false);

      void screen.load();
      await flush();
      expect(screen.snapshots()).toEqual([1]);
      expect(first.value).toMatchObject({ base64: 'snapshot-1' });
    });
  });
});

describe('the shapes of the file on a phone', () => {
  it('are the marks in whole pixels of the file, never the shapes of the screen', () => {
    // A mask whose edges fall between two pixels of the file.
    const draft: ScreenshotDraft = {
      image: { uri: 'file:///demo.jpg', width: 1170, height: 2532 },
      marks: [{ kind: 'mask', from: { x: 0.10037, y: 0.55291 }, to: { x: 0.91541, y: 0.67213 } }],
    };
    const size = { width: 740, height: 1601 };
    const shapes = snapshotShapes({ draft, size });
    expect(shapes).toEqual(toPixelMarks(draft.marks, size));
    expect(shapes).not.toEqual(toScreenMarks(draft.marks, size));
  });
});
