import {
  base64ByteLength,
  encodeWithinLimit,
  ENCODE_STEPS,
  ImageTooLargeError,
  MAX_IMAGE_BYTES,
  MAX_LONG_SIDE,
  targetSize,
} from '../imageSize';

describe('targetSize', () => {
  it('reduces the long side to 1,600 pixels and keeps the ratio', () => {
    expect(targetSize({ width: 1170, height: 2532 })).toEqual({ width: 739, height: 1600 });
    expect(targetSize({ width: 4032, height: 3024 })).toEqual({ width: 1600, height: 1200 });
    expect(targetSize({ width: 2000, height: 2000 })).toEqual({ width: 1600, height: 1600 });
  });

  it('never enlarges a small image', () => {
    expect(targetSize({ width: 750, height: 1334 })).toEqual({ width: 750, height: 1334 });
    expect(targetSize({ width: 1600, height: 900 })).toEqual({ width: 1600, height: 900 });
    expect(targetSize({ width: 1, height: 1 })).toEqual({ width: 1, height: 1 });
  });

  it('keeps at least one pixel on the short side of a thin image', () => {
    expect(targetSize({ width: 10000, height: 2 })).toEqual({ width: 1600, height: 1 });
  });

  it('applies a scale for a smaller try, and keeps the limit', () => {
    expect(targetSize({ width: 1170, height: 2532 }, 0.5)).toEqual({ width: 370, height: 800 });
    expect(targetSize({ width: 750, height: 1334 }, 0.5)).toEqual({ width: 375, height: 667 });
  });

  it('keeps the long side at 1,600 or less and the ratio within one pixel, for many sizes', () => {
    for (let width = 1; width <= 5000; width += 137) {
      for (let height = 1; height <= 5000; height += 211) {
        const out = targetSize({ width, height });
        expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(MAX_LONG_SIDE);
        expect(out.width).toBeLessThanOrEqual(width);
        expect(out.height).toBeLessThanOrEqual(height);
        expect(out.width).toBeGreaterThanOrEqual(1);
        expect(out.height).toBeGreaterThanOrEqual(1);
        // The rounding moves each side by half a pixel or less, except the floor of one pixel.
        const scale = Math.min(1, MAX_LONG_SIDE / Math.max(width, height));
        if (out.width > 1) expect(Math.abs(out.width - width * scale)).toBeLessThanOrEqual(0.5 + 1e-9);
        if (out.height > 1) expect(Math.abs(out.height - height * scale)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it('refuses a size that is not a positive number', () => {
    expect(() => targetSize({ width: 0, height: 100 })).toThrow(RangeError);
    expect(() => targetSize({ width: Number.NaN, height: 100 })).toThrow(RangeError);
    expect(() => targetSize({ width: 100, height: Infinity })).toThrow(RangeError);
  });
});

describe('base64ByteLength', () => {
  it('counts the bytes of the file, not the characters of the text', () => {
    expect(base64ByteLength('')).toBe(0);
    expect(base64ByteLength('QQ==')).toBe(1);
    expect(base64ByteLength('QUI=')).toBe(2);
    expect(base64ByteLength('QUJD')).toBe(3);
    expect(base64ByteLength(Buffer.alloc(1_000_000).toString('base64'))).toBe(1_000_000);
  });
});

describe('encodeWithinLimit', () => {
  const SOURCE = { width: 1170, height: 2532 };
  /** A fake encoder: the file has `bytesPerPixel × quality` bytes per pixel. */
  function fakeEncoder(bytesPerPixel: number) {
    const calls: { width: number; height: number; quality: number }[] = [];
    const encode = async (size: { width: number; height: number }, quality: number) => {
      calls.push({ ...size, quality });
      const bytes = Math.round(size.width * size.height * bytesPerPixel * quality);
      return { base64: Buffer.alloc(bytes).toString('base64') };
    };
    return { calls, encode };
  }

  it('keeps the first try when it is small enough', async () => {
    const { calls, encode } = fakeEncoder(0.3);
    const out = await encodeWithinLimit(SOURCE, encode);
    expect(calls).toEqual([{ width: 739, height: 1600, quality: ENCODE_STEPS[0].quality }]);
    expect(out).toMatchObject({ width: 739, height: 1600 });
    expect(out.bytes).toBe(base64ByteLength(out.base64));
    expect(out.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
  });

  it('lowers the quality, then the size, until the file is 1,000,000 bytes or less', async () => {
    const { calls, encode } = fakeEncoder(2);
    const out = await encodeWithinLimit(SOURCE, encode);
    expect(out.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls[calls.length - 1]).toEqual({ width: out.width, height: out.height, quality: expect.any(Number) });
    // Each try is smaller or of lower quality than the one before.
    for (let i = 1; i < calls.length; i += 1) {
      const before = calls[i - 1];
      const now = calls[i];
      expect(now.width * now.height * now.quality).toBeLessThan(before.width * before.height * before.quality);
    }
  });

  it('fails when even the last try is too big', async () => {
    const { encode } = fakeEncoder(20);
    await expect(encodeWithinLimit(SOURCE, encode)).rejects.toBeInstanceOf(ImageTooLargeError);
  });

  it('keeps a file of exactly 1,000,000 bytes, and refuses one byte more at every try', async () => {
    const exactly = async () => ({ base64: Buffer.alloc(1_000_000).toString('base64') });
    const out = await encodeWithinLimit(SOURCE, exactly);
    expect(out.bytes).toBe(1_000_000);

    let tries = 0;
    const oneMore = async () => {
      tries += 1;
      return { base64: Buffer.alloc(1_000_001).toString('base64') };
    };
    await expect(encodeWithinLimit(SOURCE, oneMore)).rejects.toBeInstanceOf(ImageTooLargeError);
    expect(tries).toBe(ENCODE_STEPS.length);
  });
});
