import { useCallback, type ReactNode } from 'react';

import { encodeWithinLimit, type EncodedImage } from './imageSize';
import { MARK_COLORS, toPixelMarks, type ScreenshotDraft, type Size } from './markup';

async function loadImage(uri: string): Promise<HTMLImageElement> {
  const image = new window.Image();
  image.src = uri;
  await image.decode();
  return image;
}

/**
 * Draws the image and its marks on a new canvas of `size`, and encodes it as
 * a JPEG. The canvas holds pixels only: the file has none of the metadata
 * of the picked file (no date, no device, no location), and a mask
 * replaces the pixels under it before the encoding.
 */
function encodeOnCanvas(image: HTMLImageElement, draft: ScreenshotDraft, size: Size, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  // A JPEG has no transparency: a transparent part of a PNG becomes white, not black.
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, size.width, size.height);

  for (const mark of toPixelMarks(draft.marks, size)) {
    if (mark.kind === 'mask') {
      context.fillStyle = MARK_COLORS.mask;
      context.fillRect(mark.x, mark.y, mark.width, mark.height);
    } else if (mark.points.length === 1) {
      const [p] = mark.points;
      context.fillStyle = MARK_COLORS.pen;
      context.beginPath();
      context.arc(p.x, p.y, mark.width / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.strokeStyle = MARK_COLORS.pen;
      context.lineWidth = mark.width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      mark.points.forEach((p, i) => (i === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)));
      context.stroke();
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!dataUrl.startsWith('data:image/jpeg;base64,')) throw new Error('The browser did not encode a JPEG');
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export interface ImageMerger {
  /** Mount it in the screen that merges. The web needs nothing on screen, so it is `null`. */
  renderer: ReactNode;
  /** Merges the marks into a new, reduced JPEG file of 1,000,000 bytes or less. */
  merge: (draft: ScreenshotDraft) => Promise<EncodedImage>;
}

/** The web merge: a canvas in memory. The phone merge is in `mergeImage.tsx`. */
export function useImageMerger(): ImageMerger {
  const merge = useCallback(async (draft: ScreenshotDraft) => {
    const image = await loadImage(draft.image.uri);
    return encodeWithinLimit(draft.image, async (size, quality) => ({ base64: encodeOnCanvas(image, draft, size, quality) }));
  }, []);
  return { renderer: null, merge };
}
