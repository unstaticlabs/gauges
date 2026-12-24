import {
  buildFeedbackRequest,
  emptyDraft,
  type FeedbackContext,
  type FeedbackDraft,
  type FeedbackRequest,
  hasSameContent,
  isSendable,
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
 */

export type FormStatus = 'editing' | 'sending' | 'sent' | 'rateLimited' | 'failed' | 'offline';

export interface FormState {
  draft: FeedbackDraft;
  /** The reference of the content in `draft`. */
  reference: string;
  /** The request of the first send of this content. "Try again" sends it again. */
  prepared: FeedbackRequest | null;
  /**
   * Each request that this form sent and that did not reach "Sent", oldest
   * first. It lives as long as the form, in memory only.
   */
  unconfirmed: readonly FeedbackRequest[];
  status: FormStatus;
  /** The reference of the message that the endpoint confirmed, after "Sent". */
  sentReference: string | null;
  /** The email that the sent message carried, or `null`. */
  sentEmail: string | null;
}

/** Makes a new random reference. The form passes `randomUUID` of `expo-crypto`. */
export type NewReference = () => string;

export function openForm(newReference: NewReference): FormState {
  return {
    draft: emptyDraft(),
    reference: newReference(),
    prepared: null,
    unconfirmed: [],
    status: 'editing',
    sentReference: null,
    sentEmail: null,
  };
}

const sameDraft = (a: FeedbackDraft, b: FeedbackDraft) =>
  a.kind === b.kind && a.message === b.message && a.email === b.email && a.includeSupportCode === b.includeSupportCode;

/**
 * Changes the draft. A change of the content makes it another message: it
 * gets a new reference, and the prepared request goes. When the content
 * becomes again the one of a request that did not reach "Sent", that
 * request comes back, with its reference. Nothing changes while a send runs.
 */
export function editDraft(state: FormState, patch: Partial<FeedbackDraft>, newReference: NewReference): FormState {
  if (state.status === 'sending') return state;
  const draft = { ...state.draft, ...patch };
  if (sameDraft(draft, state.draft)) return state;
  const earlier = state.unconfirmed.find((request) => hasSameContent(draft, request)) ?? null;
  return {
    draft,
    reference: earlier?.reference ?? newReference(),
    prepared: earlier,
    unconfirmed: state.unconfirmed,
    status: 'editing',
    sentReference: null,
    sentEmail: null,
  };
}

/** `true` when Send can start: a message within the limits, and no send running. */
export function canSend(state: FormState): boolean {
  return state.status !== 'sending' && isSendable(state.draft);
}

/**
 * Starts one send. The first send of a content builds the request; the next
 * ones reuse it, so they carry the same reference and the same bytes.
 */
export function startSending(state: FormState, context: FeedbackContext): FormState {
  if (!canSend(state)) return state;
  const prepared = state.prepared ?? buildFeedbackRequest(state.draft, context, state.reference);
  const unconfirmed = state.unconfirmed.includes(prepared) ? state.unconfirmed : [...state.unconfirmed, prepared];
  return { ...state, prepared, unconfirmed, status: 'sending', sentReference: null, sentEmail: null };
}

/**
 * Takes the outcome of the send. Only `sent` (the endpoint answered
 * "created" or "duplicate" with our reference) shows "Sent", and it starts
 * a new empty draft with a new reference. Each other outcome keeps the
 * draft and the prepared request for "Try again".
 */
export function finishSending(state: FormState, outcome: SendOutcome, newReference: NewReference): FormState {
  if (state.status !== 'sending' || !state.prepared) return state;
  if (outcome === 'sent') {
    return {
      draft: emptyDraft(),
      reference: newReference(),
      prepared: null,
      unconfirmed: state.unconfirmed.filter((request) => request !== state.prepared),
      status: 'sent',
      sentReference: state.prepared.reference,
      sentEmail: state.prepared.fields.find((field) => field.key === 'email')?.value ?? null,
    };
  }
  return { ...state, status: outcome };
}
