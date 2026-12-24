import { SERVER_WAIT_MS, serverFirst } from '../serverFirst';

describe('serverFirst', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('does not report an empty list from the cache, and reports offline later', () => {
    const onNext = jest.fn();
    const onError = jest.fn();
    const list = serverFirst<string>(onNext, onError);
    list.next([], true);
    expect(onNext).not.toHaveBeenCalled();
    jest.advanceTimersByTime(SERVER_WAIT_MS);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'unavailable' }));
    list.next([], false);
    expect(onNext).toHaveBeenCalledWith([]);
  });

  it('passes on an empty list from the cache after the first load', () => {
    const onNext = jest.fn();
    const list = serverFirst<string>(onNext, jest.fn());
    list.next(['a'], false);
    // The user deletes the last item while offline.
    list.next([], true);
    expect(onNext.mock.calls).toEqual([[['a']], [[]]]);
  });

  it('passes on cached items and an empty answer of the server', () => {
    const onNext = jest.fn();
    const onError = jest.fn();
    const list = serverFirst<string>(onNext, onError);
    list.next(['a'], true);
    list.next([], false);
    jest.runAllTimers();
    expect(onNext.mock.calls).toEqual([[['a']], [[]]]);
    expect(onError).not.toHaveBeenCalled();
  });
});
