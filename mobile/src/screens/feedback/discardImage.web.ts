/**
 * The web versions. The browser gives the picked file a temporary address
 * (`blob:`) and writes no copy: there is no folder of the picker.
 */

/** Frees the temporary address, so the browser lets go of the original file. Resolves `true`: nothing of the file stays in the page. */
export async function discardPickedImage(image: { uri: string } | null | undefined): Promise<boolean> {
  if (image && image.uri.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(image.uri);
  }
  return true;
}

/** The web has no folder of the picker: `null`. */
export function countPickedImages(): number | null {
  return null;
}

/** The web has no folder of the picker: nothing to empty. Resolves `null`. */
export async function clearPickedImages(): Promise<number | null> {
  return null;
}
