import { t } from '@/i18n';
import type { ConfirmOptions } from '@/ui/platform';

import type { FormState } from './draft';

/**
 * The question asked when the user leaves the form, for the form as it is
 * at that moment, or `null` when the form leaves with no question.
 *
 * - While the request leaves (`sending`, with or without a screenshot):
 *   "Leave while it sends?". The message can still arrive, so nothing is
 *   discarded; "Leave" is not red, and "Stay" is the default answer.
 * - With a text or a screenshot that was not sent, at any other state,
 *   also while the screenshot is prepared: "Discard your message?" or
 *   "Discard your screenshot?". After "Discard", nothing leaves.
 * - After "Sent", or with an empty form: no question.
 */
export function leavePrompt(state: FormState, onWeb: boolean): ConfirmOptions | null {
  if (state.status === 'sent') return null;
  if (state.status === 'sending') {
    return {
      title: t.feedback.leaveWhileSendingTitle,
      message: state.screenshot ? t.feedback.leaveWhileSendingScreenshot : t.feedback.leaveWhileSendingMessage,
      confirmLabel: t.feedback.leave,
      cancelLabel: t.feedback.stay,
      destructive: false,
    };
  }
  const hasText = state.draft.message.trim() !== '' || state.draft.email.trim() !== '';
  if (!hasText && !state.screenshot) return null;
  return {
    title: hasText ? t.feedback.unsavedTitle : t.feedback.unsavedScreenshotTitle,
    message: onWeb ? t.feedback.unsavedBodyWeb : t.feedback.unsavedBody,
    confirmLabel: t.feedback.discard,
    cancelLabel: t.feedback.keepWriting,
    destructive: true,
  };
}
