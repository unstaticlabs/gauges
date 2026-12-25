/**
 * The question asked when the user leaves the form, as the send sees it,
 * without React. On a phone, the question does not pause the app: the
 * screenshot can finish its preparation while the question shows. On every
 * device, the screen can stay a moment after "Discard". So the send asks
 * the gate before it starts (`wait`), and the answer of the user decides,
 * not the close of the screen.
 *
 * Two questions can be open at once: a tap on a reminder, or two quick
 * presses on "back", asks again while the first question shows. On Android
 * the second box closes the first with no answer; on an iPhone the boxes
 * stack. So the gate counts the open questions: while at least one is
 * open, nothing leaves, and the send waits for every answer. "Discard" or
 * "Leave" on any of them stops the send for good.
 *
 * - `asked`: a question opens.
 * - `answered`: the user answered one question; `leave` is `true` for
 *   "Discard" or "Leave". A box closed with no answer counts as "Keep
 *   writing". An answer with no open question changes no count.
 * - `left`: the user chose to leave with no question (an empty form).
 */
export function createLeaveGate() {
  let open = 0;
  let leaving = false;
  let waiting: (() => void)[] = [];

  const release = () => {
    const callbacks = waiting;
    waiting = [];
    for (const callback of callbacks) callback();
  };

  return {
    asked() {
      open += 1;
    },
    answered(leave: boolean) {
      open = Math.max(0, open - 1);
      if (leave) leaving = true;
      release();
    },
    left() {
      leaving = true;
      release();
    },
    /**
     * Resolves once no question is open: `true` when the user chose to
     * leave, before or during the wait; `false` to go on.
     */
    wait(): Promise<boolean> {
      if (leaving || open === 0) return Promise.resolve(leaving);
      return new Promise((resolve) => {
        const check = () => {
          if (leaving || open === 0) resolve(leaving);
          else waiting.push(check);
        };
        waiting.push(check);
      });
    },
  };
}

export type LeaveGate = ReturnType<typeof createLeaveGate>;
