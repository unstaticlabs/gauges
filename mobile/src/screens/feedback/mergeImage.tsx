import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, PixelRatio, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { encodeWithinLimit, MAX_LONG_SIDE, type EncodedImage } from './imageSize';
import { MarkLayer } from './MarkLayer';
import type { ScreenshotDraft, Size } from './markup';
import { measureImage } from './pickImage';

interface Job {
  key: number;
  draft: ScreenshotDraft;
  size: Size;
  quality: number;
  resolve: (result: { base64: string } & Size) => void;
  reject: (error: unknown) => void;
}

export interface ImageMerger {
  /** Mount it in the screen that merges: the phone draws the file from a view off the screen. */
  renderer: ReactNode;
  /** Merges the marks into a new, reduced JPEG file of 1,000,000 bytes or less. */
  merge: (draft: ScreenshotDraft) => Promise<EncodedImage>;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The phone merge. It draws the image and the marks (the same `MarkLayer`
 * as the mark-up screen) in a view off the screen, of exactly the pixels of
 * the file, and takes a JPEG snapshot of that view with
 * `react-native-view-shot`. The snapshot holds pixels only: no date, no
 * device, no location, and nothing under a mask. The web merge is in
 * `mergeImage.web.tsx`.
 */
export function useImageMerger(): ImageMerger {
  const [job, setJob] = useState<Job | null>(null);
  const keys = useRef(0);
  const view = useRef<ComponentRef<typeof View>>(null);

  const merge = useCallback(
    (draft: ScreenshotDraft) =>
      encodeWithinLimit(
        draft.image,
        (size, quality) =>
          new Promise<{ base64: string } & Size>((resolve, reject) => {
            keys.current += 1;
            setJob({ key: keys.current, draft, size, quality, resolve, reject });
          }),
      ).finally(() => setJob(null)),
    [],
  );

  const capture = async (current: Job) => {
    try {
      // Let the marks draw before the snapshot.
      await nextFrame();
      await nextFrame();
      const base64 = await captureRef(view, {
        format: 'jpg',
        quality: current.quality,
        result: 'base64',
        // iOS: this mode also draws a view that is larger than the screen.
        useRenderInContext: true,
      });
      const size = await measureImage(`data:image/jpeg;base64,${base64}`);
      if (Math.max(size.width, size.height) > MAX_LONG_SIDE) throw new Error(`Snapshot too large: ${size.width} × ${size.height}`);
      current.resolve({ base64, ...size });
    } catch (error) {
      current.reject(error);
    }
  };

  const ratio = PixelRatio.get();
  const renderer = job ? (
    <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View
        key={job.key}
        ref={view}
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
