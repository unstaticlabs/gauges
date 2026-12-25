/**
 * Calls back `onAction` at the next press or key on the page, once, and
 * returns how to stop before. See `watchPage`.
 */
export type PageWatcher = (onAction: () => void) => () => void;

/** The events that end the wait: a new press, and a new key. Nothing else counts. */
export const PAGE_ACTION_EVENTS = ['pointerdown', 'keydown'] as const;

/**
 * Listens on `target` (the window of the page) for the next press or key,
 * in the capture phase: the form hears it before any field or button does.
 * A key held down repeats its `keydown`; a repeat does not count.
 *
 * The listener only looks: it never calls `preventDefault` or
 * `stopPropagation`, so the press or the key does what it always does.
 */
export function listenForPageAction(target: EventTarget, onAction: () => void): () => void {
  const options = { capture: true, passive: true } as const;
  const stop = () => {
    for (const type of PAGE_ACTION_EVENTS) target.removeEventListener(type, heard, options);
  };
  function heard(event: Event) {
    if ((event as KeyboardEvent).repeat) return;
    stop();
    onAction();
  }
  for (const type of PAGE_ACTION_EVENTS) target.addEventListener(type, heard, options);
  return stop;
}
