import { clearPickedImages, discardPickedImage } from './discardImage';
import type { ScreenshotDraft } from './markup';

export interface CleanupDeps {
  discard: (image: { uri: string } | null | undefined) => Promise<boolean>;
  clear: () => Promise<number | null>;
}

/**
 * What the feedback form deletes of a screenshot, and when (see "The copy
 * of the picked image" in `README.md`). The field deletes the copy itself
 * on "Remove" and when another image takes its place; the pick deletes the
 * copy of an image that the form does not take (`pick.ts`).
 *
 * - `opened`: the form opens, or the app starts. It empties the folder of
 *   the picker, so that a copy left by a crash goes.
 * - `left`: the form closes, or the message is sent. It deletes the copy of
 *   the picked image; on the web, it frees the temporary address.
 */
export function createScreenshotCleanup(deps: CleanupDeps = { discard: discardPickedImage, clear: clearPickedImages }) {
  return {
    opened: () => deps.clear(),
    left: (screenshot: ScreenshotDraft | null | undefined) => deps.discard(screenshot?.image),
  };
}

export const screenshotCleanup = createScreenshotCleanup();
