import { t } from '@/i18n';

import type { FormStatus } from './draft';

/**
 * What screen readers hear in the feedback form, as pure rules. Each
 * result is heard once: the form announces it with one way only.
 *
 * - "Sent": no announcement. The focus goes to the title "Sent. Thank you!",
 *   so VoiceOver, TalkBack, and a web screen reader read it.
 * - An error after a send: its text.
 * - With a screenshot, the start of the request after the merge: its text.
 * - "Remove the support code" and "Add the support code back": the new line.
 * - "Copy reference": "Reference copied".
 */

/**
 * The text of each error of a send. "No network" and "too many messages"
 * have another text when the message carries a screenshot (`statusText`);
 * the failed merge and "too large" happen only with a screenshot.
 */
export const STATUS_TEXT: Partial<Record<FormStatus, string>> = {
  failed: t.feedback.failed,
  offline: t.feedback.offline,
  rateLimited: t.feedback.rateLimited,
  prepareFailed: t.feedback.prepareFailed,
  tooLarge: t.feedback.tooLarge,
};

/**
 * The text of an error after a send. With a screenshot, "no network" and
 * "too many messages" say that the screenshot stays too; "Could not send"
 * stays word for word.
 */
export function statusText(status: FormStatus, withScreenshot: boolean): string | null {
  if (withScreenshot && status === 'offline') return t.feedback.offlineWithScreenshot;
  if (withScreenshot && status === 'rateLimited') return t.feedback.rateLimitedWithScreenshot;
  return STATUS_TEXT[status] ?? null;
}

/**
 * The text to announce when the status goes from `previous` to `next`:
 * the error when a send ends with one, and, with a screenshot, the text of
 * the request when it starts after the merge. The merge itself is not
 * announced: it is often short, and the button says "Sending…".
 */
export function formAnnouncement(previous: FormStatus, next: FormStatus, withScreenshot: boolean): string | null {
  if (withScreenshot && next === 'sending' && previous !== 'sending') return t.feedback.sendingScreenshot;
  if (previous !== 'sending' && previous !== 'preparing') return null;
  return statusText(next, withScreenshot);
}

/** The text to announce when a send of a message with no screenshot goes from `previous` to `next`. */
export function sendAnnouncement(previous: FormStatus, next: FormStatus): string | null {
  return formAnnouncement(previous, next, false);
}

/** The line of the support code after the user removed it or added it back. */
export function supportCodeAnnouncement(included: boolean): string {
  return included ? t.feedback.item.supportCode : t.feedback.item.noSupportCode;
}

/**
 * The next text of a live region. A screen reader speaks a live region
 * when its text changes, so the same text twice in a row gets a no-break
 * space at the end, which is not read.
 */
export function nextLiveText(previous: string, text: string): string {
  return previous === text ? `${text}\u00a0` : text;
}

/**
 * How a platform makes a screen reader speak. iOS and Android have an
 * announcement call. The web has none (`announceForAccessibility` does
 * nothing there): it uses a live region that exists, empty, from the
 * start, because a browser often does not speak a live region that comes
 * with its text.
 */
export function announceWith(platform: string): 'announce' | 'liveRegion' {
  return platform === 'web' ? 'liveRegion' : 'announce';
}
