import type { Size } from './markup';

/** The long side of the produced image, in pixels, at most. */
export const MAX_LONG_SIDE = 1600;

/** The size of the produced JPEG file, in bytes, at most. */
export const MAX_IMAGE_BYTES = 1_000_000;

/**
 * The tries of the encoder, in order: first a lower JPEG quality, then a
 * smaller image. A screenshot fits at the first try; a detailed photo can
 * need more. `scale` applies to the size of `targetSize`.
 */
export const ENCODE_STEPS: readonly { scale: number; quality: number }[] = [
  { scale: 1, quality: 0.85 },
  { scale: 1, quality: 0.7 },
  { scale: 1, quality: 0.55 },
  { scale: 0.75, quality: 0.55 },
  { scale: 0.5, quality: 0.55 },
  { scale: 0.35, quality: 0.5 },
];

/**
 * The size of the produced image: the long side at 1,600 pixels or less,
 * the ratio kept, never larger than the source. `scale` makes it smaller
 * still, for a later try of the encoder.
 */
export function targetSize(source: Size, scale = 1): Size {
  const { width, height } = source;
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    throw new RangeError(`Invalid image size: ${width} × ${height}`);
  }
  const factor = Math.min(1, MAX_LONG_SIDE / Math.max(width, height)) * scale;
  return {
    width: Math.min(MAX_LONG_SIDE, Math.max(1, Math.round(width * factor))),
    height: Math.min(MAX_LONG_SIDE, Math.max(1, Math.round(height * factor))),
  };
}

/** The number of bytes that a base64 text holds. */
export function base64ByteLength(base64: string): number {
  if (base64.length === 0) return 0;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (base64.length / 4) * 3 - padding;
}

export interface EncodedImage extends Size {
  /** The JPEG file, in base64. */
  base64: string;
  bytes: number;
}

/** No try of the encoder gave a file of 1,000,000 bytes or less. */
export class ImageTooLargeError extends Error {
  constructor() {
    super('The image is too large, even at the smallest size.');
    this.name = 'ImageTooLargeError';
  }
}

/**
 * Encodes the image until the file is small enough: each try of
 * `ENCODE_STEPS` in turn. `encode` draws the image and its marks at `size`
 * and returns the JPEG file in base64, and the size of the file when it
 * measured it.
 */
export async function encodeWithinLimit(
  source: Size,
  encode: (size: Size, quality: number) => Promise<{ base64: string } & Partial<Size>>,
): Promise<EncodedImage> {
  for (const step of ENCODE_STEPS) {
    const size = targetSize(source, step.scale);
    const { base64, width = size.width, height = size.height } = await encode(size, step.quality);
    const bytes = base64ByteLength(base64);
    if (bytes <= MAX_IMAGE_BYTES) return { width, height, base64, bytes };
  }
  throw new ImageTooLargeError();
}
