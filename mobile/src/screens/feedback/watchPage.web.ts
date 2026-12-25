import { listenForPageAction, type PageWatcher } from './pageAction';

/**
 * On the web, the next press or key on the page ends the wait for a picked
 * image. While the file dialog of the browser is open, the page gets no
 * press and no key; some browsers never say that the dialog closed with no
 * file, so a press or a key is how the form learns it.
 */
export const watchPage: PageWatcher = (onAction) => listenForPageAction(window, onAction);
