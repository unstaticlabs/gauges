import type { PageWatcher } from './pageAction';

/**
 * On iOS and Android, nothing: the wait for a picked image ends at the
 * answer of the picker only. The picker is closed while the image comes,
 * so a touch on the form does not say that the pick ended. The web version
 * is in `watchPage.web.ts`.
 */
export const watchPage: PageWatcher | undefined = undefined;
