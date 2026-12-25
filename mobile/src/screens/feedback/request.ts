import { t } from '@/i18n';

import type { ScreenshotDraft } from './markup';
import { type ProofContents, proofText, proofTitle } from './proof';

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
/** From this length on, the form shows how many characters are left. */
export const MESSAGE_WARN_AT = 3800;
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
  | { key: 'include_account_id'; value: true }
  | { key: 'image_jpeg_base64'; value: string };

/**
 * A request, ready to send. `body` is built one time from `fields`. The
 * form keeps it, so that "Try again" sends the same bytes.
 */
export interface FeedbackRequest {
  reference: string;
  fields: readonly FeedbackField[];
  body: string;
  /**
   * The screenshot that the image of the body comes from: the picked image
   * and its marks. It is not sent. The form uses it to know the content of
   * the request, because a new merge of the same marks can give other bytes.
   */
  screenshot?: ScreenshotDraft;
}

/** The merged screenshot that a request carries: the JPEG file in base64, and what it was made from. */
export interface RequestImage {
  base64: string;
  source: ScreenshotDraft;
}

export type FieldKey = FeedbackField['key'];

/**
 * One line of "What leaves your phone". `fields` are the fields of the body
 * that the line names. The line of the support code names no field when the
 * user removed it, and the sign-in proof goes in a header, not in the body.
 */
export interface LeavingItem {
  key: 'message' | 'screenshot' | 'app' | 'email' | 'reference' | 'support_code' | 'sign_in_proof';
  fields: FieldKey[];
  title?: string;
  text: string;
}

export const emptyDraft = (): FeedbackDraft => ({ kind: 'problem', message: '', email: '', includeSupportCode: true });

/** The message counts for Send only when it has a character that is not a space. */
export const hasMessage = (draft: FeedbackDraft) => draft.message.trim().length > 0;

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `true` when the email is empty, or looks like an address and is not too long. */
export function isEmailValid(email: string): boolean {
  const value = email.trim();
  return value === '' || (value.length <= EMAIL_MAX_LENGTH && EMAIL_SHAPE.test(value));
}

/** `true` when the draft has a message, a valid email or none, and stays within the limits. */
export function isSendable(draft: FeedbackDraft): boolean {
  return hasMessage(draft) && draft.message.length <= MESSAGE_MAX_LENGTH && isEmailValid(draft.email);
}

/**
 * Builds the request. The message stays as the user typed it. An empty
 * email is left out. The support code adds `include_account_id`: the
 * endpoint then reads the user ID in the sign-in proof, never in the body.
 * A merged screenshot adds `image_jpeg_base64`, and only then.
 */
export function buildFeedbackRequest(
  draft: FeedbackDraft,
  context: FeedbackContext,
  reference: string,
  image?: RequestImage,
): FeedbackRequest {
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
  if (image) fields.push({ key: 'image_jpeg_base64', value: image.base64 });
  const body = JSON.stringify(Object.fromEntries(fields.map((field) => [field.key, field.value])));
  return image ? { reference, fields, body, screenshot: image.source } : { reference, fields, body };
}

/**
 * `true` when two screenshots are the same content: the same picked image
 * (the same address) and the same marks. Two missing screenshots are the
 * same too.
 */
export function sameScreenshot(a: ScreenshotDraft | null | undefined, b: ScreenshotDraft | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.image.uri === b.image.uri && JSON.stringify(a.marks) === JSON.stringify(b.marks);
}

/** The values of the fields of a request, by key. */
type FieldValues = { [K in FieldKey]?: Extract<FeedbackField, { key: K }>['value'] };

function valuesOf(request: FeedbackRequest): FieldValues {
  return Object.fromEntries(request.fields.map((field) => [field.key, field.value])) as FieldValues;
}

/**
 * `true` when the draft gives the same request: the same bytes with the
 * reference of `request`. An email with spaces around it counts as the
 * same, because the request leaves the spaces out. With a screenshot, the
 * same content is also the same picked image with the same marks: the
 * image of the request is then the one that it already carries, and the
 * form never merges it again.
 */
export function hasSameContent(
  draft: FeedbackDraft,
  request: FeedbackRequest,
  screenshot: ScreenshotDraft | null = null,
): boolean {
  const values = valuesOf(request);
  if (values.app_version === undefined || values.platform === undefined) return false;
  if (!sameScreenshot(screenshot, request.screenshot)) return false;
  const context = { appVersion: values.app_version, platform: values.platform };
  const text = buildFeedbackRequest(draft, context, request.reference);
  if (values.image_jpeg_base64 === undefined) return text.body === request.body;
  // An image with no screenshot to say where it comes from is never the same content.
  if (!request.screenshot) return false;
  // With an image, the body is the text fields, then the image that the
  // request already carries: the same text fields, in the same order, give
  // the same bytes. So the comparison trusts the fields, and does not read
  // the body again: the image is not written again at each keystroke.
  const kept = request.fields.filter((field) => field.key !== 'image_jpeg_base64');
  return JSON.stringify(text.fields) === JSON.stringify(kept);
}

/** `true` when the request carries an image. */
export const hasImage = (request: FeedbackRequest) => request.fields.some((field) => field.key === 'image_jpeg_base64');

/**
 * The list "What leaves your phone", from the request itself: the message
 * and its type, the screenshot, the app, the email if given, the
 * reference, the support code, and the sign-in proof.
 *
 * The line of the screenshot shows as soon as a screenshot is in the form
 * (`withScreenshot`), before Send merges it into the request: from then
 * on, Send sends it.
 */
export function leavesYourPhone(request: FeedbackRequest, proof: ProofContents, withScreenshot = false): LeavingItem[] {
  const values = valuesOf(request);
  const items: LeavingItem[] = [{ key: 'message', fields: ['message', 'kind'], text: t.feedback.item.message }];
  if (withScreenshot || values.image_jpeg_base64 !== undefined) {
    items.push({ key: 'screenshot', fields: ['image_jpeg_base64'], text: t.feedback.item.screenshot });
  }
  items.push(
    {
      key: 'app',
      fields: ['app_version', 'platform'],
      text: t.feedback.item.app(values.app_version ?? '', t.feedback.platforms[values.platform ?? 'web']),
    },
  );
  if (values.email !== undefined) items.push({ key: 'email', fields: ['email'], text: t.feedback.item.email(values.email) });
  items.push({ key: 'reference', fields: ['reference'], text: t.feedback.item.reference });
  items.push(
    values.include_account_id
      ? { key: 'support_code', fields: ['include_account_id'], text: t.feedback.item.supportCode }
      : { key: 'support_code', fields: [], text: t.feedback.item.noSupportCode },
  );
  items.push({ key: 'sign_in_proof', fields: [], title: proofTitle(proof), text: proofText(proof) });
  return items;
}
