import { isPickerCopy, pickerCopyAddress, pickerFolder } from '../pickedCopy';

const CACHE = 'file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/';

describe('pickerFolder', () => {
  it('is the folder ImagePicker of the cache, never the cache itself', () => {
    expect(pickerFolder(CACHE)).toBe(`${CACHE}ImagePicker/`);
    expect(pickerFolder('file:///data/user/0/com.example/cache')).toBe('file:///data/user/0/com.example/cache/ImagePicker/');
  });

  it('is unknown when the cache folder is unknown', () => {
    expect(pickerFolder(null)).toBeNull();
    expect(pickerFolder('')).toBeNull();
  });
});

describe('isPickerCopy', () => {
  it('knows the copy that the photo picker writes in the cache of the app', () => {
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C1D2E-5B4A-4C3D-9E8F-112233445566.jpeg`, CACHE)).toBe(true);
    expect(isPickerCopy('file:///data/user/0/com.example/cache/ImagePicker/5f0c2d1e-4b3a-4c2d-9e8f-112233445566.jpg', 'file:///data/user/0/com.example/cache')).toBe(true);
  });

  it('never takes another file for the copy', () => {
    // Elsewhere in the cache, in another app folder, or a photo of the library itself.
    expect(isPickerCopy(`${CACHE}Other/0F6C.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}0F6C.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy('file:///data/user/0/com.example/files/ImagePicker/12.jpg', 'file:///data/user/0/com.example/cache')).toBe(false);
    expect(isPickerCopy('content://media/external/images/media/12', 'file:///data/user/0/com.example/cache')).toBe(false);
    // A path that climbs out of the folder, plainly or encoded.
    expect(isPickerCopy(`${CACHE}ImagePicker/../Other/0F6C.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/%2e%2e%2fOther%2f0F6C.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/..%2F0F6C.jpeg`, CACHE)).toBe(false);
    // A file in a folder inside the folder of the picker.
    expect(isPickerCopy(`${CACHE}ImagePicker/sub/0F6C.jpeg`, CACHE)).toBe(false);
    // No cache folder known.
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C.jpeg`, null)).toBe(false);
    // The folder itself, a name with no extension, or with two dots.
    expect(isPickerCopy(`${CACHE}ImagePicker/`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C.tar.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/..`, CACHE)).toBe(false);
    // A name with an underscore or a space.
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C_1D2E.jpeg`, CACHE)).toBe(false);
    expect(isPickerCopy(`${CACHE}ImagePicker/0F6C 1D2E.jpeg`, CACHE)).toBe(false);
  });
});

describe('pickerCopyAddress', () => {
  const NAME = '0F6C1D2E-5B4A-4C3D-9E8F-112233445566.jpeg';
  const IOS_CACHE = 'file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/';

  it('builds the address in the folder of the picker from the name of a listed file', () => {
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/${NAME}`, IOS_CACHE)).toBe(`${IOS_CACHE}ImagePicker/${NAME}`);
  });

  it('does not depend on how the system spells the address of the listed file', () => {
    // On an iPhone, /var is a link to /private/var: a listing can use either spelling.
    const listed = `file:///private/var/mobile/Containers/Data/Application/ABC/Library/Caches/ImagePicker/${NAME}`;
    expect(pickerCopyAddress(listed, IOS_CACHE)).toBe(`${IOS_CACHE}ImagePicker/${NAME}`);
    expect(pickerCopyAddress(`/private/var/mobile/Containers/Data/Application/ABC/Library/Caches/ImagePicker/${NAME}`, IOS_CACHE)).toBe(
      `${IOS_CACHE}ImagePicker/${NAME}`,
    );
  });

  it('gives no address for a name that is not simple, a folder, or an unknown cache', () => {
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/%2e%2e%2fOther.jpeg`, IOS_CACHE)).toBeNull();
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/photo_1.jpeg`, IOS_CACHE)).toBeNull();
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/sub/`, IOS_CACHE)).toBeNull();
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/..`, IOS_CACHE)).toBeNull();
    expect(pickerCopyAddress(`${IOS_CACHE}ImagePicker/${NAME}`, null)).toBeNull();
  });
});
