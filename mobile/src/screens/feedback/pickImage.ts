import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';

import { discardPickedImage } from './discardImage';
import type { Size } from './markup';

/** The image that the user picked, with its size as the app shows it. */
export interface PickedImage extends Size {
  uri: string;
}

/** The size of an image as `Image` draws it, so that the marks match what the user sees. */
export function measureImage(uri: string): Promise<Size> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => (width > 0 && height > 0 ? resolve({ width, height }) : reject(new Error('Empty image'))),
      (error) => reject(error instanceof Error ? error : new Error(String(error))),
    );
  });
}

/**
 * Opens the photo picker of the system for one image, or the file dialog
 * of the browser on the web. The app gets the picked image only: the
 * system picker needs no access to the photo library, and the app never
 * asks for it. Resolves `null` when the user cancels.
 *
 * On the web, call it directly from a press: browsers open the file dialog
 * only for a user action.
 */
export async function pickImage(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    // With no editing, iOS uses the system picker that needs no permission.
    allowsEditing: false,
    allowsMultipleSelection: false,
    exif: false,
    base64: false,
    quality: 1,
    // A HEIC photo comes as a JPEG, which every platform draws.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const [asset] = result.assets;
  try {
    if (asset.type && asset.type !== 'image') throw new Error('Not an image');
    const size = await measureImage(asset.uri);
    return { uri: asset.uri, ...size };
  } catch (error) {
    // The image cannot be used: its copy must not stay on the device.
    await discardPickedImage(asset);
    throw error;
  }
}
