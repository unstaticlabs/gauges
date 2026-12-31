import { DONE_HOLD_MS, keepOrder, startDone } from '../doneMoment';

describe('startDone', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('writes at the tap, also when the row goes away at once', () => {
    const write = jest.fn();
    const endLook = jest.fn();
    // The unmount of the row stops the timer.
    clearTimeout(startDone(write, endLook));
    expect(write).toHaveBeenCalledTimes(1);
    jest.runAllTimers();
    expect(write).toHaveBeenCalledTimes(1);
    expect(endLook).not.toHaveBeenCalled();
  });

  it('ends the done look later', () => {
    const endLook = jest.fn();
    startDone(() => {}, endLook);
    jest.advanceTimersByTime(DONE_HOLD_MS);
    expect(endLook).toHaveBeenCalledTimes(1);
  });
});

describe('keepOrder', () => {
  const rows = ['b', 'c', 'a'].map((id) => ({ gauge: { id } }));
  const ids = (list: readonly { gauge: { id: string } }[]) => list.map((row) => row.gauge.id);

  it('keeps the old places while the animation runs', () => {
    expect(ids(keepOrder(rows, ['a', 'b', 'c']))).toEqual(['a', 'b', 'c']);
  });

  it('puts a new row at the end, and drops no row', () => {
    expect(ids(keepOrder(rows, ['c']))).toEqual(['c', 'b', 'a']);
    expect(ids(keepOrder(rows, null))).toEqual(['b', 'c', 'a']);
  });
});
