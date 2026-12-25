import { endPicking, type FormState, type NewReference, startPicking, takeScreenshot } from './draft';
import type { PageWatcher } from './pageAction';
import type { PickedImage } from './pickImage';

export interface PickDeps {
  /** Opens the photo picker (`pickImage`): the image, `null` when the user cancels, or an error. */
  pick: () => Promise<PickedImage | null>;
  /** The form as it is now: not as it was at the tap. */
  read: () => FormState;
  /** Takes each new state of the form. */
  write: (state: FormState) => void;
  /** `false` once the form closed: the form then takes nothing. */
  isOpen: () => boolean;
  /** Deletes the copy of a picked image that the form did not take (`discardPickedImage`). */
  discard: (image: PickedImage) => Promise<unknown>;
  newReference: NewReference;
  /**
   * On the web only (`watchPage`): calls back at the next press or key on
   * the page, and returns how to stop. With none, the wait ends at the
   * answer of the picker only, as on iOS and Android.
   */
  watch?: PageWatcher;
}

/** How a tap on "Add a screenshot" ended: the image is in the form, the user canceled, or the form did not take it. */
export type PickResult = 'taken' | 'canceled' | 'refused';

/**
 * What one tap on "Add a screenshot" does, without React. On an iPhone,
 * the picker closes first and makes the copy of the image after, so the
 * image can come late:
 *
 * - from the tap until the pick ends, Send cannot start (`picking`);
 * - an image that comes when the form cannot take it (a send runs, the
 *   message is sent, the form closed, or a screenshot is in the form)
 *   changes nothing, and its copy is deleted at once;
 * - a cancel or an error gives Send back.
 *
 * On the web, some browsers never say that the file dialog closed with no
 * file. While the dialog is open, the page gets no press and no key; so
 * the next press or key on the page (`watch`) ends the wait too. The image
 * of that pick can still come after: the form takes it if it can.
 *
 * Two picks can run at once on the web: a press ends the wait of the first
 * pick before its dialog answers, and the user then picks in that first
 * dialog. So the image of any pick goes in the form when the form can take
 * it, and the form takes one image only. The wait belongs to the last pick:
 * a cancel, an error, or a refused image of an older pick does not end it.
 */
export function createPicker(deps: PickDeps) {
  /** The number of the last pick that started. */
  let last = 0;

  /** The wait ended with no image in the form. A closed form takes no new state. */
  const end = () => {
    if (deps.isOpen()) deps.write(endPicking(deps.read()));
  };

  const drop = async (image: PickedImage) => {
    try {
      await deps.discard(image);
    } catch {
      // The folder of the picker is emptied again when the app starts and when the form opens.
    }
  };

  return {
    /**
     * Resolves how the tap ended, or `null` when the tap did nothing: a
     * pick already runs, or the form cannot take an image. Rejects with the
     * error of the picker; the form is then as before the tap. A pick that
     * is no longer the last one never rejects.
     */
    async add(): Promise<PickResult | null> {
      const before = deps.read();
      const picking = startPicking(before);
      if (picking === before) return null;
      deps.write(picking);
      last += 1;
      const pick = last;
      const isLast = () => pick === last;

      // The press that opened the picker is over: only a new press or key ends the wait.
      let stop: (() => void) | null = null;
      const stopWatching = () => {
        stop?.();
        stop = null;
      };
      stop =
        deps.watch?.(() => {
          stopWatching();
          if (isLast()) end();
        }) ?? null;

      let image: PickedImage | null;
      try {
        image = await deps.pick();
      } catch (error) {
        if (!isLast()) return 'canceled';
        end();
        throw error;
      } finally {
        stopWatching();
      }
      if (!image) {
        if (isLast()) end();
        return 'canceled';
      }

      const next = deps.isOpen() ? takeScreenshot(deps.read(), { image, marks: [] }, deps.newReference) : null;
      if (!next) {
        await drop(image);
        if (isLast()) end();
        return 'refused';
      }
      deps.write(next);
      return 'taken';
    },
  };
}
