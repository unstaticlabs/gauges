import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { DONE_ANIMATION_MS, keepOrder } from './doneMoment';

/**
 * Keeps the rows in their places while the fill animation of "Done" runs.
 * The write happens at once, so the data already has the new order. Call
 * `hold` right before the write.
 */
export function useHeldOrder<T extends { gauge: { id: string } }>(
  rows: readonly T[],
): { shown: readonly T[]; hold: () => void } {
  const [held, setHeld] = useState<string[] | null>(null);
  const shown = keepOrder(rows, held);
  const ids = useRef<string[]>([]);
  useLayoutEffect(() => {
    ids.current = shown.map((row) => row.gauge.id);
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const hold = useCallback(() => {
    setHeld(ids.current);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHeld(null), DONE_ANIMATION_MS);
  }, []);
  return { shown, hold };
}
