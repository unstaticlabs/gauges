import { Directory, File, Paths } from 'expo-file-system';

import { isPickerCopy, pickerCopyAddress, pickerFolder } from './pickedCopy';

/**
 * The copies that the photo picker leaves in the cache of the app
 * (`<cache>/ImagePicker/`). The rules of the paths are in `pickedCopy.ts`:
 * these functions never delete a file outside that folder. The web versions
 * are in `discardImage.web.ts`.
 */

function cacheUri(): string | null {
  try {
    return Paths.cache.uri;
  } catch {
    return null;
  }
}

/**
 * Deletes the copy of the picked image. Call it when the screenshot leaves
 * the form: "Remove", a new image in its place, the form closes, or the
 * message is sent. Resolves `true` when no copy is left: the copy is
 * deleted, or the image is not a file of the device. Resolves `false` when
 * the delete did not happen: a file of the device (`file:`) that is not a
 * copy of the picker, or a delete that failed.
 */
export async function discardPickedImage(image: { uri: string } | null | undefined): Promise<boolean> {
  if (!image) return true;
  if (!image.uri.startsWith('file:')) return true;
  if (!isPickerCopy(image.uri, cacheUri())) return false;
  try {
    const file = new File(image.uri);
    if (file.exists) file.delete();
    return !file.exists;
  } catch {
    return false;
  }
}

/** The files and folders in `<cache>/ImagePicker/`, or `null` when the folder cannot be read. */
function pickerEntries(): (File | Directory)[] | null {
  const folder = pickerFolder(cacheUri());
  if (!folder) return null;
  try {
    const directory = new Directory(folder);
    return directory.exists ? directory.list() : [];
  } catch {
    return null;
  }
}

/** The number of files and folders left in `<cache>/ImagePicker/`, or `null` when it cannot be read. */
export function countPickedImages(): number | null {
  return pickerEntries()?.length ?? null;
}

/**
 * Empties `<cache>/ImagePicker/`: every copy that the picker left, also
 * after the app was closed, or crashed, with a screenshot in the form. The
 * app uses the picker for nothing else. The development preview calls it
 * when it opens; it is exported for the feedback form, which does not show
 * the screenshot yet. It deletes only the copies of the picker in that
 * folder, by their name, at the address that the app builds
 * (`pickerCopyAddress`).
 * Resolves the number of files left in the folder (`0` when it is empty),
 * or `null` when the folder cannot be read.
 */
export async function clearPickedImages(): Promise<number | null> {
  const cache = cacheUri();
  for (const entry of pickerEntries() ?? []) {
    if (!(entry instanceof File)) continue;
    // By the name of the file, at the address that the app builds: not by the address that the system lists.
    const uri = pickerCopyAddress(entry.uri, cache);
    if (!uri) continue;
    try {
      new File(uri).delete();
    } catch {
      // Counted below as a file left.
    }
  }
  return countPickedImages();
}
