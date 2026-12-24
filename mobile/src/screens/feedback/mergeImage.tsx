import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { encodeWithinLimit, type EncodedImage } from './imageSize';
import { MarkLayer } from './MarkLayer';
import type { ScreenshotDraft, Size } from './markup';
import {
  assertSnapshotSize,
  createMergeQueue,
  MergeCancelledError,
  SNAPSHOT_TIMEOUT_MS,
  withTimeout,
} from './mergeGuards';
import { measureImage } from './pickImage';

type Snapshot = { base64: string } & Size;

/** One snapshot of the image at one size and quality, for one try of the encoder. */
interface Job {
  key: number;
  draft: ScreenshotDraft;
  size: Size;
  quality: number;
  resolve: (result: Snapshot) => void;
  reject: (error: unknown) => void;
}

export interface ImageMerger {
  /** Mount it in the screen that merges: the phone draws the file from a view off the screen. */
  renderer: ReactNode;
  /**
   * Merges the marks into a new, reduced JPEG file of 1,000,000 bytes or
   * less. One merge at a time: a second call while one runs fails with
   * `MergeBusyError`. It fails, and never gives a doubtful file, when the
   * snapshot takes too long, when the screen closes, or when the snapshot
   * does not have exactly the size asked for.
   */
  merge: (draft: ScreenshotDraft) => Promise<EncodedImage>;
}

type ViewInstance = ComponentRef<typeof View>;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The phone merge. It draws the image and the marks (the same `MarkLayer`
 * as the mark-up screen) in a view off the screen, of the size of the file,
 * and takes a JPEG snapshot of that view with `react-native-view-shot`. The
 * snapshot holds pixels only: no date, no device, no location, and nothing
 * under a mask. The guards are in `mergeGuards.ts`. The web merge is in
 * `mergeImage.web.tsx`.
 */
export function useImageMerger(): ImageMerger {
  const [job, setJob] = useState<Job | null>(null);
  const [queue] = useState(createMergeQueue);
  const keys = useRef(0);
  // The view of each snapshot, by its key: a snapshot never takes the view of another one.
  const views = useRef(new Map<number, ViewInstance>());
  const current = useRef<Job | null>(null);

  // The screen closes: the running merge fails, and its late snapshot is ignored.
  useEffect(
    () => () => {
      queue.cancel();
      current.current?.reject(new MergeCancelledError());
      current.current = null;
    },
    [queue],
  );

  const merge = useCallback(
    (draft: ScreenshotDraft) =>
      queue
        .run((signal) =>
          encodeWithinLimit(draft.image, (size, quality) => {
            if (signal.cancelled) return Promise.reject(new MergeCancelledError());
            keys.current += 1;
            const key = keys.current;
            const snapshot = new Promise<Snapshot>((resolve, reject) => {
              const next: Job = { key, draft, size, quality, resolve, reject };
              current.current = next;
              setJob(next);
            });
            return withTimeout(snapshot, SNAPSHOT_TIMEOUT_MS).finally(() => {
              if (current.current?.key === key) current.current = null;
            });
          }),
        )
        .finally(() => setJob(null)),
    [queue],
  );

  const capture = async (mine: Job) => {
    try {
      // Let the marks draw before the snapshot.
      await nextFrame();
      await nextFrame();
      const view = views.current.get(mine.key);
      if (!view || current.current?.key !== mine.key) throw new MergeCancelledError();
      const base64 = await captureRef(view, {
        format: 'jpg',
        quality: mine.quality,
        result: 'base64',
        // iOS: this mode also draws a view that is larger than the screen.
        useRenderInContext: true,
        // Android scales the snapshot to exactly these pixels. iOS draws the view at
        // the scale of the screen; the size check below refuses a file that is off.
        ...(Platform.OS === 'android' ? { width: mine.size.width, height: mine.size.height } : null),
      });
      if (current.current?.key !== mine.key) throw new MergeCancelledError();
      const actual = await measureImage(`data:image/jpeg;base64,${base64}`);
      assertSnapshotSize(mine.size, actual);
      mine.resolve({ base64, ...actual });
    } catch (error) {
      mine.reject(error);
    }
  };

  const ratio = PixelRatio.get();
  const renderer = job ? (
    <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View
        key={job.key}
        ref={(view) => {
          if (view) views.current.set(job.key, view);
          else views.current.delete(job.key);
        }}
        collapsable={false}
        style={{ width: job.size.width / ratio, height: job.size.height / ratio, backgroundColor: '#FFFFFF' }}
      >
        <Image
          source={{ uri: job.draft.image.uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="stretch"
          fadeDuration={0}
          onLoad={() => void capture(job)}
          onError={() => job.reject(new Error('Could not load the image'))}
        />
        <MarkLayer marks={job.draft.marks} image={job.size} width={job.size.width / ratio} height={job.size.height / ratio} />
      </View>
    </View>
  ) : null;

  return { renderer, merge };
}

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -100000, top: 0 },
});
