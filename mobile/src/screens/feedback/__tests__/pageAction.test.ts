/**
 * The listener that ends the wait for a picked image on the web
 * (`listenForPageAction`). A plain `EventTarget` stands for the window.
 */
import { listenForPageAction } from '../pageAction';

/** An event of `type`; `repeat` as a held key gives it. */
const event = (type: string, repeat = false) => {
  const made = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(made, 'repeat', { value: repeat });
  return made;
};

describe('the end of the wait on the web', () => {
  it.each(['pointerdown', 'keydown'])('a new %s ends it, once', (type) => {
    const page = new EventTarget();
    const onAction = jest.fn();
    listenForPageAction(page, onAction);
    page.dispatchEvent(event(type));
    page.dispatchEvent(event(type));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it.each(['focus', 'focusin', 'visibilitychange', 'pointermove', 'pointerup', 'scroll', 'wheel', 'keyup', 'input'])(
    '%s does not end it',
    (type) => {
      const page = new EventTarget();
      const onAction = jest.fn();
      listenForPageAction(page, onAction);
      page.dispatchEvent(event(type));
      expect(onAction).not.toHaveBeenCalled();
    },
  );

  it('the repeat of a held key does not end it: the key that opened the dialog can still repeat', () => {
    const page = new EventTarget();
    const onAction = jest.fn();
    listenForPageAction(page, onAction);
    page.dispatchEvent(event('keydown', true));
    expect(onAction).not.toHaveBeenCalled();
    page.dispatchEvent(event('keydown'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'keydown'])('the %s keeps its effect: nothing is prevented or stopped', (type) => {
    const page = new EventTarget();
    const onAction = jest.fn();
    const after = jest.fn();
    listenForPageAction(page, onAction);
    page.addEventListener(type, after);
    const action = event(type);
    expect(page.dispatchEvent(action)).toBe(true);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(action.defaultPrevented).toBe(false);
    // A plain EventTarget has no parent to show the propagation: its flag does.
    expect(action.cancelBubble).toBe(false);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('stop removes the listening', () => {
    const page = new EventTarget();
    const onAction = jest.fn();
    const stop = listenForPageAction(page, onAction);
    stop();
    page.dispatchEvent(event('pointerdown'));
    page.dispatchEvent(event('keydown'));
    expect(onAction).not.toHaveBeenCalled();
  });
});
