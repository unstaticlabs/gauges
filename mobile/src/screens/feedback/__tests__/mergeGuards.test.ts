import {
  assertSnapshotSize,
  MergeBusyError,
  MergeCancelledError,
  MergeTimeoutError,
  SnapshotSizeError,
  createMergeQueue,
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
