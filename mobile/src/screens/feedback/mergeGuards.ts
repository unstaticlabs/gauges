import type { Size } from './markup';

/**
 * The guards of the phone merge: pure functions, no React. The merge must
 * answer, answer for itself, and give exactly the file it was asked for,
 * or fail clearly: a doubtful file must never leave the phone.
 */

/** The time a snapshot of the image may take, in milliseconds. */
export const SNAPSHOT_TIMEOUT_MS = 15_000;

export class MergeTimeoutError extends Error {
  constructor() {
    super('The merge did not answer in time.');
    this.name = 'MergeTimeoutError';
  }
}

export class MergeBusyError extends Error {
  constructor() {
    super('Another merge is running.');
    this.name = 'MergeBusyError';
  }
}

export class MergeCancelledError extends Error {
  constructor() {
    super('The merge was cancelled.');
    this.name = 'MergeCancelledError';
  }
}

export class SnapshotSizeError extends Error {
  constructor(requested: Size, actual: Size) {
    super(`The snapshot is ${actual.width} × ${actual.height}, not ${requested.width} × ${requested.height}.`);
    this.name = 'SnapshotSizeError';
  }
}

/** Gives the result of `promise`, or fails with `MergeTimeoutError` after `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new MergeTimeoutError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Refuses a snapshot whose size is not exactly the size asked for: an extra pixel is an empty band. */
export function assertSnapshotSize(requested: Size, actual: Size): void {
  if (actual.width !== requested.width || actual.height !== requested.height) {
    throw new SnapshotSizeError(requested, actual);
  }
}

/** Tells a running merge that its result is not wanted anymore. */
export interface MergeSignal {
  readonly cancelled: boolean;
}

/**
 * One merge at a time. `run` refuses a second merge while one runs.
 * `cancel` (the screen closes) makes the running merge fail, even if its
 * snapshot comes later.
 */
export function createMergeQueue() {
  let current: { cancelled: boolean } | null = null;
  return {
    async run<T>(merge: (signal: MergeSignal) => Promise<T>): Promise<T> {
      if (current) throw new MergeBusyError();
      const signal = { cancelled: false };
      current = signal;
      try {
        const result = await merge(signal);
        if (signal.cancelled) throw new MergeCancelledError();
        return result;
      } finally {
        if (current === signal) current = null;
      }
    },
    cancel() {
      if (current) current.cancelled = true;
      current = null;
    },
  };
}
