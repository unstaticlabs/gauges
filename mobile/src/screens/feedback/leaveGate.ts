/**
 * The question asked when the user leaves the form, as the send sees it,
 * without React. On a phone, the question does not pause the app: the
 * screenshot can finish its preparation while the question shows. On every
 * device, the screen can stay a moment after "Discard". So the send asks
 * the gate before it starts (`wait`), and the answer of the user decides,
 * not the close of the screen.
 *
 * - `asked`: a question opens.
 * - `answered`: the user answered it; `leave` is `true` for "Discard" or
 *   "Leave". A box closed with no answer counts as "Keep writing".
 * - `left`: the user chose to leave with no question (an empty form).
 */
export function createLeaveGate() {
  let asking = false;
  let leaving = false;
  let waiting: (() => void)[] = [];

  const release = () => {
    const callbacks = waiting;
    waiting = [];
    for (const callback of callbacks) callback();
  };

  return {
    asked() {
      asking = true;
    },
    answered(leave: boolean) {
      asking = false;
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
      if (leaving || !asking) return Promise.resolve(leaving);
      return new Promise((resolve) => {
        const check = () => {
          if (leaving || !asking) resolve(leaving);
          else waiting.push(check);
        };
        waiting.push(check);
      });
    },
  };
}

export type LeaveGate = ReturnType<typeof createLeaveGate>;
