import {
  assertSnapshotSize,
  MergeBusyError,
  MergeCancelledError,
  MergeTimeoutError,
  SnapshotSizeError,
  createMergeQueue,
  snapshotTarget,
  withTimeout,
} from '../mergeGuards';

describe('withTimeout', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('gives the result when it comes in time', async () => {
    await expect(withTimeout(Promise.resolve('file'), 1000)).resolves.toBe('file');
  });

  it('refuses a result that never comes', async () => {
    const never = new Promise<string>(() => undefined);
    const result = withTimeout(never, 1000);
    jest.advanceTimersByTime(1000);
    await expect(result).rejects.toBeInstanceOf(MergeTimeoutError);
  });

  it('passes on an error', async () => {
    await expect(withTimeout(Promise.reject(new Error('load')), 1000)).rejects.toThrow('load');
  });
});

describe('assertSnapshotSize', () => {
  it('accepts exactly the size asked for', () => {
    expect(() => assertSnapshotSize({ width: 740, height: 1600 }, { width: 740, height: 1600 })).not.toThrow();
  });

  it('refuses one pixel more or less, on either side', () => {
    for (const actual of [
      { width: 741, height: 1600 },
      { width: 739, height: 1600 },
      { width: 740, height: 1601 },
      { width: 740, height: 1599 },
    ]) {
      expect(() => assertSnapshotSize({ width: 740, height: 1600 }, actual)).toThrow(SnapshotSizeError);
    }
  });
});

describe('snapshotTarget', () => {
  it('asks Android for the pixels of the file', () => {
    expect(snapshotTarget('android', { width: 740, height: 1600 }, 2.625)).toEqual({ width: 740, height: 1600 });
  });

  it('asks iOS for points that give back exactly the pixels, at each size up to 1,600 and each scale', () => {
    // iOS makes the image at this size in points, times the scale of the screen.
    for (const ratio of [1, 2, 3]) {
      for (let pixels = 1; pixels <= 1600; pixels += 1) {
        const target = snapshotTarget('ios', { width: pixels, height: pixels }, ratio);
        expect(target.width * ratio).toBe(pixels);
        expect(target.height * ratio).toBe(pixels);
      }
    }
  });

  it('gives iOS the size in double precision, not the single precision of the layout', () => {
    // The layout keeps 740 / 3 as 246.66667175..., and 246.66667175... × 3 is 740.0000153.
    const layout = Math.fround(740 / 3);
    expect(layout * 3).not.toBe(740);
    expect(snapshotTarget('ios', { width: 740, height: 1600 }, 3).width * 3).toBe(740);
  });
});

describe('createMergeQueue', () => {
  it('runs one merge at a time and refuses a second one while the first runs', async () => {
    const queue = createMergeQueue();
    let finish: (value: string) => void = () => undefined;
    const first = queue.run(() => new Promise<string>((resolve) => (finish = resolve)));
    await expect(queue.run(async () => 'second')).rejects.toBeInstanceOf(MergeBusyError);
    finish('first');
    await expect(first).resolves.toBe('first');
    // When the first one is over, the next one runs.
    await expect(queue.run(async () => 'third')).resolves.toBe('third');
  });

  it('frees the queue after a failure', async () => {
    const queue = createMergeQueue();
    await expect(queue.run(async () => Promise.reject(new Error('snapshot')))).rejects.toThrow('snapshot');
    await expect(queue.run(async () => 'next')).resolves.toBe('next');
  });

  it('tells a running merge that it is cancelled, and refuses its result', async () => {
    const queue = createMergeQueue();
    let finish: (value: string) => void = () => undefined;
    let seen = false;
    const running = queue.run(async (signal) => {
      const value = await new Promise<string>((resolve) => (finish = resolve));
      seen = signal.cancelled;
      return value;
    });
    queue.cancel();
    finish('late file');
    await expect(running).rejects.toBeInstanceOf(MergeCancelledError);
    expect(seen).toBe(true);
  });
});
