/**
 * The copy of the picked image. On iOS and Android, the photo picker copies
 * the picked image, whole and with its metadata, into the folder
 * `ImagePicker` of the cache of the app. The app deletes that copy when the
 * user removes the screenshot (`discardPickedImage`). This file holds the
 * pure test of the path, so that the app never deletes another file.
 */

const PICKER_FOLDER = 'ImagePicker/';

/** True when `uri` is a file inside the folder of the picker, in the cache folder `cacheUri`. */
export function isPickerCopy(uri: string, cacheUri: string | null): boolean {
  if (!cacheUri) return false;
  const folder = (cacheUri.endsWith('/') ? cacheUri : `${cacheUri}/`) + PICKER_FOLDER;
  if (!uri.startsWith(folder)) return false;
  const name = uri.slice(folder.length);
  return name.length > 0 && !name.includes('/') && name !== '..' && name !== '.';
}
