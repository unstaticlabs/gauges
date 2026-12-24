import { isPickerCopy } from '../pickedCopy';

const CACHE = 'file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/';

describe('isPickerCopy', () => {
  it('knows the copy that the photo picker writes in the cache of the app', () => {
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C.jpeg`, CACHE)).toBe(true);
    expect(isPickerCopy('file:///data/user/0/com.example/cache/ImagePicker/12.jpg', 'file:///data/user/0/com.example/cache')).toBe(true);
  });

  it('never takes another file for the copy', () => {
    // Elsewhere in the cache, in another app folder, or a photo of the library itself.
    expect(isPickerCopy(`${CACHE}Other/0F6C.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy('file:///data/user/0/com.example/files/ImagePicker/12.jpg', 'file:///data/user/0/com.example/cache')).toBe(false);
    expect(isPickerCopy('content://media/external/images/media/12', 'file:///data/user/0/com.example/cache')).toBe(false);
    // A path that climbs out of the folder.
    expect(isPickerCopy(`${CACHE}ImagePicker/../Other/0F6C.jpeg`, CACHE)).toBe(false);
    // No cache folder known.
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C.jpeg`, null)).toBe(false);
    // The folder itself.
    expect(isPickerCopy(`${CACHE}ImagePicker/`, CACHE)).toBe(false);
  });
});
