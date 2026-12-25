/**
 * The copy of the picked image. On iOS and Android, the photo picker copies
 * the picked image, whole and with its metadata, into the folder
 * `ImagePicker` of the cache of the app, under a name such as
 * `0F6C1D2E-....jpeg`. The app deletes that copy (`discardImage.ts`). This
 * file holds the pure rules of the paths, so that the app never deletes
 * another file.
 */

const PICKER_FOLDER = 'ImagePicker/';

/** A simple file name: letters, digits, and dashes, one dot, and an extension. Nothing that can climb out. */
const SIMPLE_NAME = /^[A-Za-z0-9-]+\.[A-Za-z0-9]+$/;

/** The folder of the picker, `<cache>/ImagePicker/`, or `null` when the cache folder is not known. */
export function pickerFolder(cacheUri: string | null): string | null {
  if (!cacheUri) return null;
  return (cacheUri.endsWith('/') ? cacheUri : `${cacheUri}/`) + PICKER_FOLDER;
}

/** True when `uri` is a file directly inside the folder of the picker, in the cache folder `cacheUri`. */
export function isPickerCopy(uri: string, cacheUri: string | null): boolean {
  const folder = pickerFolder(cacheUri);
  if (!folder || !uri.startsWith(folder)) return false;
  return SIMPLE_NAME.test(uri.slice(folder.length));
}

/**
 * The address to delete for a file that the system listed in the folder of
 * the picker: the folder that the app builds itself, plus the name of the
 * file. It does not depend on how the system spells the address of a listed
 * file: on an iPhone, `/var` is a link to `/private/var`, and a listing can
 * use either spelling. `null` when the cache folder is unknown, or when the
 * name is not a simple name (`isPickerCopy`).
 */
export function pickerCopyAddress(listedUri: string, cacheUri: string | null): string | null {
  const folder = pickerFolder(cacheUri);
  if (!folder) return null;
  const name = listedUri.slice(listedUri.lastIndexOf('/') + 1);
  const uri = folder + name;
  return isPickerCopy(uri, cacheUri) ? uri : null;
}
