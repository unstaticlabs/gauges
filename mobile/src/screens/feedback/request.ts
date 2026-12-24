import { t } from '@/i18n';

/**
 * The request of the feedback form. One object, `FeedbackRequest`, gives
 * both the bytes that the app sends and the list "What leaves your phone",
 * so that the list can never say less than the request.
 *
 * The fields follow the contract of the feedback endpoint (see "Feedback"
 * in `mobile/README.md`).
 */

export type FeedbackKind = 'problem' | 'idea' | 'other';
export type FeedbackPlatform = 'ios' | 'android' | 'web';

export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['problem', 'idea', 'other'];
export const MESSAGE_MAX_LENGTH = 4000;
export const EMAIL_MAX_LENGTH = 254;

/** What the user typed and chose in the form. */
export interface FeedbackDraft {
  kind: FeedbackKind;
  message: string;
  email: string;
  includeSupportCode: boolean;
}

/** What the app adds: it does not come from the user. */
export interface FeedbackContext {
  appVersion: string;
  platform: FeedbackPlatform;
}

/** One field of the JSON body, in the order of the body. */
export type FeedbackField =
  | { key: 'reference'; value: string }
  | { key: 'kind'; value: FeedbackKind }
  | { key: 'message'; value: string }
  | { key: 'app_version'; value: string }
  | { key: 'platform'; value: FeedbackPlatform }
  | { key: 'email'; value: string }
  | { key: 'include_account_id'; value: true };

/**
 * A request, ready to send. `body` is built one time from `fields`. The
 * form keeps it, so that "Try again" sends the same bytes.
 */
export interface FeedbackRequest {
  reference: string;
  fields: readonly FeedbackField[];
  body: string;
}

/** One line of "What leaves your phone". */
export interface LeavingItem {
  key: FeedbackField['key'] | 'sign_in_proof';
  text: string;
}

export const emptyDraft = (): FeedbackDraft => ({ kind: 'problem', message: '', email: '', includeSupportCode: true });

/** The message counts for Send only when it has a character that is not a space. */
export const hasMessage = (draft: FeedbackDraft) => draft.message.trim().length > 0;

/** `true` when the draft has a message and stays within the limits. */
export function isSendable(draft: FeedbackDraft): boolean {
  return (
    hasMessage(draft) && draft.message.length <= MESSAGE_MAX_LENGTH && draft.email.trim().length <= EMAIL_MAX_LENGTH
  );
}

/**
 * Builds the request. The message stays as the user typed it. An empty
 * email is left out. The support code adds `include_account_id`: the
 * endpoint then reads the user ID in the sign-in proof, never in the body.
 */
export function buildFeedbackRequest(draft: FeedbackDraft, context: FeedbackContext, reference: string): FeedbackRequest {
  const email = draft.email.trim();
  const fields: FeedbackField[] = [
    { key: 'reference', value: reference },
    { key: 'kind', value: draft.kind },
    { key: 'message', value: draft.message },
    { key: 'app_version', value: context.appVersion },
    { key: 'platform', value: context.platform },
  ];
  if (email) fields.push({ key: 'email', value: email });
  if (draft.includeSupportCode) fields.push({ key: 'include_account_id', value: true });
  const body = JSON.stringify(Object.fromEntries(fields.map((field) => [field.key, field.value])));
  return { reference, fields, body };
}

/**
 * The list "What leaves your phone": one line for each field of the body,
 * in the same order, then the sign-in proof, which goes in a header.
 */
export function leavesYourPhone(request: FeedbackRequest): LeavingItem[] {
  const items = request.fields.map((field): LeavingItem => {
    switch (field.key) {
      case 'reference':
        return { key: field.key, text: t.feedback.item.reference };
      case 'kind':
        return { key: field.key, text: t.feedback.item.kind(t.feedback.kinds[field.value]) };
      case 'message':
        return { key: field.key, text: t.feedback.item.message };
      case 'app_version':
        return { key: field.key, text: t.feedback.item.appVersion(field.value) };
      case 'platform':
        return { key: field.key, text: t.feedback.item.platform(t.feedback.platforms[field.value]) };
      case 'email':
        return { key: field.key, text: t.feedback.item.email(field.value) };
      case 'include_account_id':
        return { key: field.key, text: t.feedback.item.supportCode };
    }
  });
  return [...items, { key: 'sign_in_proof', text: t.feedback.item.signInProof }];
}

