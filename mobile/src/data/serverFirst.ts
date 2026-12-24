/** After this time with no answer from the server, the list reports that it is offline. */
export const SERVER_WAIT_MS = 8000;

/**
 * Holds back an empty list that comes from the cache. The website keeps no
 * data, so such a list only says that the server did not answer yet. It is
 * not the same as "no gauges". After `SERVER_WAIT_MS`, it reports
 * `unavailable`, and a later answer still arrives.
 */
export function serverFirst<T>(
  onNext: (items: T[]) => void,
  onError: (error: unknown) => void,
): { next: (items: T[], fromCache: boolean) => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    timer = null;
    onError(Object.assign(new Error('The server did not answer.'), { code: 'unavailable' }));
  }, SERVER_WAIT_MS);
  // Only the first load waits. Later, an empty list from the cache is real: the
  // user deleted the last item while offline.
  let delivered = false;
  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    next: (items, fromCache) => {
      if (!delivered && items.length === 0 && fromCache) return;
      delivered = true;
      stop();
      onNext(items);
    },
    stop,
  };
}
