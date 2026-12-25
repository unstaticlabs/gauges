import type { ScreenshotDraft } from './markup';

/**
 * The removal of the screenshot of the form, without React. It is the one
 * path of each "Remove": the button of the field, "Remove" in the mark-up
 * screen, and "Remove the screenshot" under "too large".
 */
export interface ScreenshotRemoval {
  /** Asks "Remove the screenshot?" (`confirmRemove`). */
  confirm: () => Promise<boolean>;
  /** Deletes the copy of the picked image (`discardScreenshot`). Resolves `true` when no copy is left. */
  discard: (draft: ScreenshotDraft) => Promise<boolean>;
  /** Takes the screenshot out of the form: in the feedback form, through `editScreenshot`, which also drops the kept requests of this image. */
  change: (next: null) => void;
  /** Called with the answer of the delete of the copy. */
  onDiscard?: (deleted: boolean) => void;
}

/** Removes the screenshot without asking: the caller asked already. The copy leaves the device, once. */
export function removeScreenshot(screenshot: ScreenshotDraft, removal: ScreenshotRemoval): void {
  void removal.discard(screenshot).then((deleted) => removal.onDiscard?.(deleted));
  removal.change(null);
}

/** Asks first, then removes the screenshot. Resolves `true` when it is removed; "Cancel" changes nothing. */
export async function askToRemoveScreenshot(screenshot: ScreenshotDraft | null, removal: ScreenshotRemoval): Promise<boolean> {
  if (!screenshot || !(await removal.confirm())) return false;
  removeScreenshot(screenshot, removal);
  return true;
}
