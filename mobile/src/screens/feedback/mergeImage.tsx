import { useEffect, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import type { EncodedImage } from './imageSize';
import { MarkLayer } from './MarkLayer';
import { toPixelMarks, type ScreenshotDraft } from './markup';
import { MergeCancelledError, snapshotTarget } from './mergeGuards';
import { createPhoneMerge, type SnapshotJob } from './phoneMerge';
import { measureImage } from './pickImage';

export interface ImageMerger {
  /** Mount it in the screen that merges: the phone draws the file from a view off the screen. */
  renderer: ReactNode;
  /**
   * Merges the marks into a new, reduced JPEG file of 1,000,000 bytes or
   * less. One merge at a time: a second call while one runs fails with
   * `MergeBusyError`, and the running merge goes on and gives its file. A
   * merge fails, and never gives a doubtful file, when the snapshot takes
   * too long, when the screen closes, or when the snapshot does not have
   * exactly the size asked for.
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
 * under a mask. The order of the merge is in `phoneMerge.ts`, its guards in
 * `mergeGuards.ts`. The web merge is in `mergeImage.web.tsx`.
 */
export function useImageMerger(): ImageMerger {
  const [job, setJob] = useState<SnapshotJob | null>(null);
  const [{ phone, views }] = useState(() => {
    // The view of each snapshot, by its key: a snapshot never takes the view of another one.
    const mounted = new Map<number, ViewInstance>();
    const merge = createPhoneMerge({
      show: setJob,
      snapshot: async (mine) => {
        // Let the marks draw before the snapshot.
        await nextFrame();
        await nextFrame();
        const view = mounted.get(mine.key);
        if (!view) throw new MergeCancelledError();
        return captureRef(view, {
          format: 'jpg',
          quality: mine.quality,
          result: 'base64',
          // iOS: this mode also draws a view that is larger than the screen.
          useRenderInContext: true,
          // Pixels on Android, points on iOS: see `snapshotTarget`.
          ...snapshotTarget(Platform.OS, mine.size, PixelRatio.get()),
        });
      },
      measure: (base64) => measureImage(`data:image/jpeg;base64,${base64}`),
    });
    return { phone: merge, views: mounted };
  });

  // The screen closes: the running merge fails, and its late snapshot is ignored.
  useEffect(() => () => phone.close(), [phone]);

  const ratio = PixelRatio.get();
  const renderer = job ? (
    <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View
        key={job.key}
        ref={(view) => {
          if (view) views.set(job.key, view);
          else views.delete(job.key);
        }}
        collapsable={false}
        style={{ width: job.size.width / ratio, height: job.size.height / ratio, backgroundColor: '#FFFFFF' }}
      >
        <Image
          source={{ uri: job.draft.image.uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="stretch"
          fadeDuration={0}
          onLoad={() => void phone.loaded(job.key)}
          onError={() => phone.failed(job.key, new Error('Could not load the image'))}
        />
        <MarkLayer
          shapes={toPixelMarks(job.draft.marks, job.size)}
          image={job.size}
          width={job.size.width / ratio}
          height={job.size.height / ratio}
        />
      </View>
    </View>
  ) : null;

  return { renderer, merge: phone.merge };
}

const styles = StyleSheet.create({
  offscreen: { position: 'absolute', left: -100000, top: 0 },
});
