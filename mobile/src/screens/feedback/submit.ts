import {
  canSend,
  failPreparing,
  finishSending,
  type FormState,
  type NewReference,
  needsMerge,
  startPreparing,
  startSending,
} from './draft';
import { ImageTooLargeError } from './imageSize';
import type { ScreenshotDraft } from './markup';
import type { FeedbackContext, FeedbackRequest, RequestImage } from './request';
import { type SendOutcome, timeoutFor } from './send';

export interface SubmitDeps {
  context: FeedbackContext;
  /** Merges the marks into a new JPEG file (`useImageMerger().merge`). */
  merge: (screenshot: ScreenshotDraft) => Promise<{ base64: string }>;
  /** Sends the request one time (`sendFeedback`), within `timeoutMs`. */
  send: (request: FeedbackRequest, timeoutMs: number) => Promise<SendOutcome>;
  newReference: NewReference;
  /** Takes each new state of the form: the merge, the request, then the end. */
  onState: (state: FormState) => void;
  /** `false` once the form closed: a merge that ends then sends nothing. */
  isOpen: () => boolean;
  /**
   * Resolves once no question to leave the form is open: `true` when the
   * user chose to leave (`createLeaveGate().wait`). After the merge, the
   * send waits for it, and sends nothing when the user left.
   */
  leaving?: () => Promise<boolean>;
  /** Called after "Sent" with the screenshot that left with the message: the form deletes its copy. */
  onSent?: (screenshot: ScreenshotDraft) => void;
}

/**
 * What one tap on Send does, without React: merge the screenshot if the
 * content has no request yet, build the request one time, send it, and
 * read the answer. One send at a time: a tap while one runs does nothing,
 * so a double tap gives one merge and one request.
 *
 * The request leaves only once no question to leave the form is open
 * (`leaving`): on a phone, the screenshot can finish its preparation while
 * the question shows, and the form stays "preparing" until the answer.
 * "Discard" or "Leave", given before or after the end of the preparation,
 * stops the send; "Keep writing" lets it go on, with no second tap.
 */
export function createSubmitter(deps: SubmitDeps) {
  let running = false;
  return {
    /** Resolves the last state of the form, or `null` when the tap did nothing. */
    async submit(state: FormState): Promise<FormState | null> {
      if (running || !canSend(state)) return null;
      running = true;
      try {
        let current = state;
        let image: RequestImage | undefined;
        if (needsMerge(current) && current.screenshot) {
          const screenshot = current.screenshot;
          current = startPreparing(current);
          deps.onState(current);
          try {
            const merged = await deps.merge(screenshot);
            image = { base64: merged.base64, source: screenshot };
          } catch (error) {
            const failed = failPreparing(current, error instanceof ImageTooLargeError);
            deps.onState(failed);
            return failed;
          }
          if (!deps.isOpen()) return null;
          if (deps.leaving && (await deps.leaving())) return null;
          if (!deps.isOpen()) return null;
        }
        const sending = startSending(current, deps.context, image);
        if (sending.status !== 'sending' || !sending.prepared) return null;
        deps.onState(sending);
        const outcome = await deps.send(sending.prepared, timeoutFor(sending.prepared));
        const done = finishSending(sending, outcome, deps.newReference);
        deps.onState(done);
        if (done.status === 'sent' && sending.screenshot) deps.onSent?.(sending.screenshot);
        return done;
      } finally {
        running = false;
      }
    },
  };
}
