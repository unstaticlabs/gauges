import { finishSending, type FormState, type NewReference, startSending } from './draft';
import type { FeedbackContext } from './request';
import { sendFeedback, type SendOptions } from './send';

export interface SubmitOptions {
  /** The address of the endpoint (`FEEDBACK_URL`). */
  url: string;
  context: FeedbackContext;
  getProof: SendOptions['getProof'];
  onProof?: SendOptions['onProof'];
  fetch: typeof fetch;
  newReference: NewReference;
  timeoutMs?: number;
}

/** Applies the result of a send to the form as it is then. */
export type Finish = (current: FormState) => FormState;

/**
 * What a tap on Send does, outside React: it starts the send (the form
 * shows "Sending…" through `onStart`), sends one request, and gives the
 * change that shows the result. A tap while a send runs does nothing, also
 * on a fast double tap, so each tap sends one request at most.
 */
export function createSubmitter() {
  let running = false;
  return {
    /** Gives `null` when nothing was sent: no message, or a send already runs. */
    async submit(form: FormState, options: SubmitOptions, onStart: (started: FormState) => void): Promise<Finish | null> {
      if (running) return null;
      const started = startSending(form, options.context);
      if (started === form || !started.prepared) return null;
      running = true;
      onStart(started);
      try {
        // The proof goes to the configured address only, and stays inside `sendFeedback`.
        const outcome = await sendFeedback({
          url: options.url,
          getProof: options.getProof,
          onProof: options.onProof,
          request: started.prepared,
          fetch: options.fetch,
          timeoutMs: options.timeoutMs,
        });
        return (current) => finishSending(current, outcome, options.newReference);
      } finally {
        running = false;
      }
    },
  };
}
