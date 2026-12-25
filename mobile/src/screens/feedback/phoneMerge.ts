import { encodeWithinLimit, type EncodedImage } from './imageSize';
import { type PixelMark, type ScreenshotDraft, type Size, toPixelMarks } from './markup';
import { assertSnapshotSize, createMergeQueue, MergeCancelledError, SNAPSHOT_TIMEOUT_MS, withTimeout } from './mergeGuards';

/** One snapshot of the image at one size and quality, for one try of the encoder. */
export interface SnapshotJob {
  key: number;
  draft: ScreenshotDraft;
  size: Size;
  quality: number;
}

/**
 * The shapes that the phone merge draws over the image of a job: the marks
 * in whole pixels of the file (`toPixelMarks`). A mask of the file hides
 * whole pixels, never fewer than the mask drawn. The screen draws other
 * shapes (`toScreenMarks`); the file never takes them.
 */
export function snapshotShapes(job: Pick<SnapshotJob, 'draft' | 'size'>): PixelMark[] {
  return toPixelMarks(job.draft.marks, job.size);
}

export interface PhoneMergeDeps {
  /** Mounts the view off the screen of a job, or none. */
  show: (job: SnapshotJob | null) => void;
  /**
   * Takes the JPEG snapshot of the view of a job, in base64. Fails with
   * `MergeCancelledError` when that view is not mounted anymore.
   */
  snapshot: (job: SnapshotJob) => Promise<string>;
  /** The size in pixels of a JPEG file in base64. */
  measure: (base64: string) => Promise<Size>;
  /** The time a snapshot may take, in milliseconds. */
  timeoutMs?: number;
}

export interface PhoneMerge {
  /** See `ImageMerger.merge` in `mergeImage.tsx`. */
  merge: (draft: ScreenshotDraft) => Promise<EncodedImage>;
  /** The image of the view of job `key` is loaded: take the snapshot. */
  loaded: (key: number) => Promise<void>;
  /** The image of the view of job `key` cannot load. */
  failed: (key: number, error: unknown) => void;
  /** The screen closes: the running merge fails, and its late snapshot is ignored. */
  close: () => void;
}

interface Pending {
  job: SnapshotJob;
  resolve: (snapshot: { base64: string } & Size) => void;
  reject: (error: unknown) => void;
}

/**
 * The phone merge without React, so that a test can run it: one merge at a
 * time, one view per try, a time limit, and the exact size. `mergeImage.tsx`
 * gives it the view off the screen and `react-native-view-shot`.
 */
export function createPhoneMerge(deps: PhoneMergeDeps): PhoneMerge {
  const queue = createMergeQueue();
  const timeoutMs = deps.timeoutMs ?? SNAPSHOT_TIMEOUT_MS;
  let keys = 0;
  let current: Pending | null = null;

  const take = (signal: { readonly cancelled: boolean }, draft: ScreenshotDraft, size: Size, quality: number) => {
    if (signal.cancelled) return Promise.reject(new MergeCancelledError());
    keys += 1;
    const job: SnapshotJob = { key: keys, draft, size, quality };
    const snapshot = new Promise<{ base64: string } & Size>((resolve, reject) => {
      current = { job, resolve, reject };
      deps.show(job);
    });
    return withTimeout(snapshot, timeoutMs).finally(() => {
      if (current?.job === job) current = null;
    });
  };

  return {
    // Only the merge that runs removes its view: a refused call touches nothing of it.
    merge: (draft) =>
      queue.run((signal) =>
        encodeWithinLimit(draft.image, (size, quality) => take(signal, draft, size, quality)).finally(() => {
          if (!signal.cancelled) deps.show(null);
        }),
      ),

    loaded: async (key) => {
      const mine = current;
      if (!mine || mine.job.key !== key) return;
      try {
        const base64 = await deps.snapshot(mine.job);
        if (current !== mine) throw new MergeCancelledError();
        const actual = await deps.measure(base64);
        assertSnapshotSize(mine.job.size, actual);
        mine.resolve({ base64, ...actual });
      } catch (error) {
        mine.reject(error);
      }
    },

    failed: (key, error) => {
      if (current?.job.key === key) current.reject(error);
    },

    close: () => {
      queue.cancel();
      current?.reject(new MergeCancelledError());
      current = null;
    },
  };
}
