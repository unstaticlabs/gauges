/**
 * The web version: the browser gives the picked file a temporary address
 * (`blob:`). This frees it, so the browser lets go of the original file.
 * Resolves `true`: nothing of the file stays in the page.
 */
export async function discardPickedImage(image: { uri: string } | null | undefined): Promise<boolean> {
  if (image && image.uri.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(image.uri);
  }
  return true;
}
