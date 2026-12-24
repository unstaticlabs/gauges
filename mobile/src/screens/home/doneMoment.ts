/**
 * The "Done" moment of a row. The write comes first: the row can go away at
 * any time (a back move, a new search text, a closed tab), and the action of
 * the user must not depend on an animation.
 */

/** The time the fill animation runs before the row moves to its new place. */
export const DONE_ANIMATION_MS = 700;
/** The time the row keeps the done look. */
export const DONE_HOLD_MS = 1600;

/**
 * Writes the execution at once, then ends the done look later. Gives the
 * timer of the look, so that an unmount can stop it. A stop of the timer
 * does not touch the write.
 */
export function startDone(write: () => void, endLook: () => void): ReturnType<typeof setTimeout> {
  write();
  return setTimeout(endLook, DONE_HOLD_MS);
}

/**
 * Gives `rows` in the order of the IDs in `held`. A row that `held` does not
 * name goes to the end. With `held` of `null`, the order does not change.
 */
export function keepOrder<T extends { gauge: { id: string } }>(rows: readonly T[], held: readonly string[] | null): readonly T[] {
  if (held === null) return rows;
  const place = new Map(held.map((id, index) => [id, index]));
  const at = (row: T) => place.get(row.gauge.id) ?? held.length;
  return [...rows].sort((a, b) => at(a) - at(b));
}
