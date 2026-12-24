import { File, Paths } from 'expo-file-system';

import { isPickerCopy } from './pickedCopy';

/**
 * Deletes the copy of the picked image that the photo picker wrote in the
 * cache of the app (`<cache>/ImagePicker/`). Call it when the screenshot
 * leaves the form: "Remove", a new image in its place, the form closes, or
 * the message is sent. It never deletes a file outside that folder.
 * Resolves `true` when no copy is left. The web version is in
 * `discardImage.web.ts`.
 */
export async function discardPickedImage(image: { uri: string } | null | undefined): Promise<boolean> {
  if (!image) return true;
  let cache: string | null = null;
  try {
    cache = Paths.cache.uri;
  } catch {
    cache = null;
  }
  if (!isPickerCopy(image.uri, cache)) return true;
  try {
    const file = new File(image.uri);
    if (file.exists) file.delete();
    return !file.exists;
  } catch {
    return false;
  }
}
