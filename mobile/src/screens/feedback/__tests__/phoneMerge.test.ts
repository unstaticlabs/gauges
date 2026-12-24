import type { ScreenshotDraft, Size } from '../markup';
import { MergeBusyError, MergeCancelledError, SNAPSHOT_TIMEOUT_MS } from '../mergeGuards';
import { createPhoneMerge, type SnapshotJob } from '../phoneMerge';

const DRAFT: ScreenshotDraft = { image: { uri: 'file:///demo.jpg', width: 740, height: 1600 }, marks: [] };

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
function setup() {
  let shown: SnapshotJob | null = null;
  let openFrames: () => void = () => undefined;
  let frames = Promise.resolve();
  const sizes = new Map<string, Size>();
  const phone = createPhoneMerge({
    show: (job) => {
      shown = job;
    },
    snapshot: async (job) => {
      await frames;
      if (shown?.key !== job.key) throw new MergeCancelledError();
      const base64 = `snapshot-${job.key}`;
      sizes.set(base64, job.size);
      return base64;
    },
    measure: async (base64) => sizes.get(base64) ?? { width: 0, height: 0 },
  });
  return {
    phone,
    shown: () => shown,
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
});
