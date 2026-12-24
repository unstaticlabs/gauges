import { endPicking, type FormState, type NewReference, startPicking, takeScreenshot } from './draft';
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
 *   message is sent, the form closed) changes nothing, and its copy is
 *   deleted at once;
 * - a cancel or an error gives Send back.
 */
export function createPicker(deps: PickDeps) {
  /** The pick ended with no image in the form. A closed form takes no new state. */
  const end = () => {
    if (deps.isOpen()) deps.write(endPicking(deps.read()));
  };

  return {
    /**
     * Resolves how the tap ended, or `null` when the tap did nothing: a
     * pick already runs, or the form cannot take an image. Rejects with the
     * error of the picker; the form is then as before the tap.
     */
    async add(): Promise<PickResult | null> {
      const before = deps.read();
      const picking = startPicking(before);
      if (picking === before) return null;
      deps.write(picking);

      let image: PickedImage | null;
      try {
        image = await deps.pick();
      } catch (error) {
        end();
        throw error;
      }
      if (!image) {
        end();
        return 'canceled';
      }

      const next = deps.isOpen() ? takeScreenshot(deps.read(), { image, marks: [] }, deps.newReference) : null;
      if (!next) {
        try {
          await deps.discard(image);
        } catch {
          // The folder of the picker is emptied again when the app starts and when the form opens.
        }
        end();
        return 'refused';
      }
      deps.write(next);
      return 'taken';
    },
  };
}
