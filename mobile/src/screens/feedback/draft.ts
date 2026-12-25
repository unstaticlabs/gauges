import type { ScreenshotDraft } from './markup';
import {
  buildFeedbackRequest,
  emptyDraft,
  type FeedbackContext,
  type FeedbackDraft,
  type FeedbackRequest,
  hasImage,
  hasSameContent,
  isSendable,
  type RequestImage,
  sameScreenshot,
} from './request';
import type { SendOutcome } from './send';

/**
 * The state of the open feedback form, as pure functions. The form keeps it
 * in React state only: the draft is never written to the device.
 *
 * The reference:
 * - is made when the form opens;
 * - stays for "Try again", with the same bytes (`prepared`);
 * - is new when the content changes, and after a sent message;
 * - comes back, with the same bytes, when the content becomes again one
 *   that the form sent without "Sent" (`unconfirmed`). That first request
 *   may have reached the endpoint, so the endpoint keeps the message once.
 *
 * The content is the text fields and the screenshot: the picked image and
 * its marks. A screenshot is merged one time, at the first Send of a
 * content (`preparing`); the request keeps the merged file, and "Try
 * again" sends those bytes. A new merge of the same marks can give other
 * bytes, so the form never merges a content again while it keeps its
 * request.
 */

export type FormStatus =
  | 'editing'
  /** Send merges the marks into the image, before the request leaves. */
  | 'preparing'
  | 'sending'
  | 'sent'
  | 'rateLimited'
  | 'failed'
  | 'offline'
  /** The merge failed: the time limit, the screen closed, or the merge refused. Nothing left. */
  | 'prepareFailed'
  /** The image stays larger than the limit, even made smaller. Nothing left. */
  | 'tooLarge';

/**
 * Each request that carries an image holds it twice in memory, in base64:
 * in `fields` and in `body`. With an image of 1 MB at most, that is about
 * 2.8 MB for each request. The form keeps at most this many of them in
 * `unconfirmed`.
 */
export const MAX_UNCONFIRMED_IMAGES = 3;

export interface FormState {
  draft: FeedbackDraft;
  /** The screenshot in the form: the picked image and its marks, or `null`. */
  screenshot: ScreenshotDraft | null;
  /** The reference of the content in `draft` and `screenshot`. */
  reference: string;
  /** The request of the first send of this content. "Try again" sends it again. */
  prepared: FeedbackRequest | null;
  /**
   * Each request that this form sent and that did not reach "Sent", oldest
   * first. It lives as long as the form, in memory only. It keeps at most
   * `MAX_UNCONFIRMED_IMAGES` requests with an image, and loses a request
   * with an image when its image leaves the form.
   */
  unconfirmed: readonly FeedbackRequest[];
  status: FormStatus;
  /** The reference of the message that the endpoint confirmed, after "Sent". */
  sentReference: string | null;
  /** The email that the sent message carried, or `null`. */
  sentEmail: string | null;
  /**
   * `true` from the tap on "Add a screenshot" until the picked image is in
   * the form, refused, or the pick ends with no image. On an iPhone, the
   * picker closes before the image is ready. On the web, the next press or
   * key on the page ends it too (`pick.ts`). Send cannot start meanwhile.
   */
  picking: boolean;
}

/** Makes a new random reference. The form passes `randomUUID` of `expo-crypto`. */
export type NewReference = () => string;

export function openForm(newReference: NewReference): FormState {
  return {
    draft: emptyDraft(),
    screenshot: null,
    reference: newReference(),
    prepared: null,
    unconfirmed: [],
    status: 'editing',
    sentReference: null,
    sentEmail: null,
    picking: false,
  };
}

const sameDraft = (a: FeedbackDraft, b: FeedbackDraft) =>
  a.kind === b.kind && a.message === b.message && a.email === b.email && a.includeSupportCode === b.includeSupportCode;

/** `true` while Send runs: the merge, then the request. Nothing in the form changes then. */
export const isBusy = (state: FormState) => state.status === 'preparing' || state.status === 'sending';

/** Drops the requests whose image is the picked image `uri`: that image left the form, and cannot come back. */
const withoutImage = (requests: readonly FeedbackRequest[], uri: string) =>
  requests.filter((request) => request.screenshot?.image.uri !== uri);

/**
 * The new content of the form. When it is again the content of a request
 * that did not reach "Sent", that request comes back, with its reference
 * and its bytes; else the content gets a new reference.
 */
function changeContent(
  state: FormState,
  draft: FeedbackDraft,
  screenshot: ScreenshotDraft | null,
  unconfirmed: readonly FeedbackRequest[],
  newReference: NewReference,
): FormState {
  const earlier = unconfirmed.find((request) => hasSameContent(draft, request, screenshot)) ?? null;
  // "Too large" follows the screenshot: a change of the text keeps it, and Send stays off.
  const status = state.status === 'tooLarge' && sameScreenshot(screenshot, state.screenshot) ? 'tooLarge' : 'editing';
  return {
    draft,
    screenshot,
    reference: earlier?.reference ?? newReference(),
    prepared: earlier,
    unconfirmed,
    status,
    sentReference: null,
    sentEmail: null,
    picking: state.picking,
  };
}

/**
 * Changes the draft. A change of the content makes it another message: it
 * gets a new reference, and the prepared request goes. When the content
 * becomes again the one of a request that did not reach "Sent", that
 * request comes back, with its reference. Nothing changes while a send runs.
 */
export function editDraft(state: FormState, patch: Partial<FeedbackDraft>, newReference: NewReference): FormState {
  if (isBusy(state)) return state;
  const draft = { ...state.draft, ...patch };
  if (sameDraft(draft, state.draft)) return state;
  return changeContent(state, draft, state.screenshot, state.unconfirmed, newReference);
}

/**
 * Changes the screenshot: a new image, new marks, or none ("Remove").
 * When the picked image leaves the form, each kept request with that image
 * goes: it cannot come back. New marks on the same image keep them, so
 * that the same marks again bring back their request. Nothing changes
 * while a send runs.
 */
export function editScreenshot(state: FormState, screenshot: ScreenshotDraft | null, newReference: NewReference): FormState {
  if (isBusy(state)) return state;
  if (sameScreenshot(screenshot, state.screenshot)) return { ...state, screenshot };
  const leaving = state.screenshot && state.screenshot.image.uri !== screenshot?.image.uri ? state.screenshot.image.uri : null;
  const unconfirmed = leaving ? withoutImage(state.unconfirmed, leaving) : state.unconfirmed;
  return changeContent(state, state.draft, screenshot, unconfirmed, newReference);
}

/**
 * `true` when Send can start: a message within the limits, no send
 * running, and no pick of an image in progress. After "too large", Send
 * stays off until the screenshot changes.
 */
export function canSend(state: FormState): boolean {
  return !isBusy(state) && !state.picking && state.status !== 'tooLarge' && isSendable(state.draft);
}

/**
 * `true` when the area above Send shows "Remove the screenshot", under the
 * error: after "too large" only, while the screenshot is in the form. Send
 * stays off in that state, and "Remove" in the field can be more than a
 * screen higher.
 */
export function showsRemoveUnderStatus(state: FormState): boolean {
  return state.status === 'tooLarge' && state.screenshot !== null;
}

/**
 * `true` when the form can take a picked image: no send runs, the message
 * is not sent, and no screenshot is in the form. An image that comes when
 * this is `false` changes nothing (see `pick.ts`).
 */
export function canTakeScreenshot(state: FormState): boolean {
  return !isBusy(state) && state.status !== 'sent' && state.screenshot === null;
}

/** The tap on "Add a screenshot": the pick starts, and Send waits for its end. */
export function startPicking(state: FormState): FormState {
  if (state.picking || !canTakeScreenshot(state)) return state;
  return { ...state, picking: true };
}

/** The pick ended with no image in the form: Send can start again. */
export function endPicking(state: FormState): FormState {
  return state.picking ? { ...state, picking: false } : state;
}

/**
 * The picked image, with no marks yet, as the screenshot of the form, and
 * the end of the pick. `null` when the form cannot take it
 * (`canTakeScreenshot`): the form stays as it is.
 */
export function takeScreenshot(state: FormState, screenshot: ScreenshotDraft, newReference: NewReference): FormState | null {
  if (!canTakeScreenshot(state)) return null;
  return endPicking(editScreenshot(state, screenshot, newReference));
}

/** `true` when Send must merge the screenshot first: a screenshot, and no request kept for this content. */
export const needsMerge = (state: FormState) => state.screenshot !== null && state.prepared === null;

/** Send, with a screenshot to merge: the form shows the first step. Nothing is kept yet. */
export function startPreparing(state: FormState): FormState {
  if (!canSend(state) || !needsMerge(state)) return state;
  return { ...state, status: 'preparing', sentReference: null, sentEmail: null };
}

/**
 * The merge failed: nothing left, and no request is kept. The text, the
 * screenshot, and its marks stay. After "too large", Send stays off until
 * the screenshot changes; after any other failure, Send tries again.
 */
export function failPreparing(state: FormState, tooLarge: boolean): FormState {
  if (state.status !== 'preparing') return state;
  return { ...state, status: tooLarge ? 'tooLarge' : 'prepareFailed' };
}

/** Keeps at most `MAX_UNCONFIRMED_IMAGES` requests with an image: the oldest goes first. */
function limitImages(requests: readonly FeedbackRequest[]): readonly FeedbackRequest[] {
  let extra = requests.filter(hasImage).length - MAX_UNCONFIRMED_IMAGES;
  if (extra <= 0) return requests;
  return requests.filter((request) => {
    if (extra > 0 && hasImage(request)) {
      extra -= 1;
      return false;
    }
    return true;
  });
}

/**
 * Starts one send. The first send of a content builds the request; the next
 * ones reuse it, so they carry the same reference and the same bytes. With
 * a screenshot, the first send needs the merged file (`image`); a kept
 * request never takes a new one.
 */
export function startSending(state: FormState, context: FeedbackContext, image?: RequestImage): FormState {
  // After the merge, the form is still `preparing`: that is the one busy state that may start the request.
  const ready = state.status === 'preparing' ? isSendable(state.draft) : canSend(state);
  if (!ready) return state;
  let prepared = state.prepared;
  if (!prepared) {
    if (state.screenshot && (!image || !sameScreenshot(image.source, state.screenshot))) return state;
    prepared = buildFeedbackRequest(state.draft, context, state.reference, state.screenshot ? image : undefined);
  }
  const unconfirmed = state.unconfirmed.includes(prepared) ? state.unconfirmed : limitImages([...state.unconfirmed, prepared]);
  return { ...state, prepared, unconfirmed, status: 'sending', sentReference: null, sentEmail: null };
}

/**
 * Takes the outcome of the send. Only `sent` (the endpoint answered
 * "created" or "duplicate" with our reference) shows "Sent", and it starts
 * a new empty draft with a new reference, with no screenshot. Each other
 * outcome keeps the draft, the screenshot, and the prepared request for
 * "Try again".
 */
export function finishSending(state: FormState, outcome: SendOutcome, newReference: NewReference): FormState {
  if (state.status !== 'sending' || !state.prepared) return state;
  if (outcome === 'sent') {
    const sent = state.prepared;
    const rest = state.unconfirmed.filter((request) => request !== sent);
    return {
      draft: emptyDraft(),
      screenshot: null,
      reference: newReference(),
      prepared: null,
      // The screenshot leaves the form with "Sent": the requests of its image go too.
      unconfirmed: state.screenshot ? withoutImage(rest, state.screenshot.image.uri) : rest,
      status: 'sent',
      sentReference: sent.reference,
      sentEmail: sent.fields.find((field) => field.key === 'email')?.value ?? null,
      picking: state.picking,
    };
  }
  return { ...state, status: outcome };
}
