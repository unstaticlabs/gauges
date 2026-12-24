import { clearPickedImages, countPickedImages, discardPickedImage } from '../discardImage';

const CACHE = 'file:///data/user/0/com.example/cache/';
const FOLDER = `${CACHE}ImagePicker/`;

/** The files of a fake device, by their address. */
const mockFiles = new Set<string>();
/** The files that the fake device keeps: their delete does nothing, and throws nothing. */
const mockKept = new Set<string>();
/** The files whose delete throws, as a delete that the system refuses. */
const mockBroken = new Set<string>();
/**
 * How the fake device spells the addresses that it lists, when it does not
 * use the spelling of the folder: on an iPhone, `/var` is a link to
 * `/private/var`, and a listing can use either spelling.
 */
const mockListing: { from: string; to: string } = { from: '', to: '' };
/** When `true`, the fake device lists a subfolder with no "/" at the end of its address, as a file would be. */
const mockBareFolders = { on: false };

jest.mock('expo-file-system', () => {
  class File {
    readonly uri: string;
    constructor(path: string) {
      this.uri = path;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    delete() {
      // A delete at the address of a folder takes the folder and all that it holds.
      const inFolder = [...mockFiles].filter((path) => path.startsWith(`${this.uri}/`));
      if (!mockFiles.has(this.uri) && inFolder.length > 0) {
        for (const path of inFolder) mockFiles.delete(path);
        return;
      }
      if (!mockFiles.has(this.uri)) throw new Error('No such file');
      if (mockBroken.has(this.uri)) throw new Error('Not allowed');
      if (!mockKept.has(this.uri)) mockFiles.delete(this.uri);
    }
  }
  class Directory {
    readonly uri: string;
    constructor(path: string) {
      this.uri = path.endsWith('/') || mockBareFolders.on ? path : `${path}/`;
    }
    get exists() {
      return [...mockFiles].some((path) => path.startsWith(this.uri));
    }
    list() {
      const entries = new Map<string, File | Directory>();
      const listed = (path: string) => (mockListing.from ? path.replace(mockListing.from, mockListing.to) : path);
      for (const path of mockFiles) {
        if (!path.startsWith(this.uri)) continue;
        const [first, ...rest] = path.slice(this.uri.length).split('/');
        if (rest.length === 0) entries.set(path, new File(listed(path)));
        else entries.set(`${this.uri}${first}/`, new Directory(listed(`${this.uri}${first}${mockBareFolders.on ? '' : '/'}`)));
      }
      return [...entries.values()];
    }
  }
  return { File, Directory, Paths: { cache: { uri: 'file:///data/user/0/com.example/cache/' } } };
});

const COPY = `${FOLDER}5f0c2d1e-4b3a-4c2d-9e8f-112233445566.jpg`;
const OTHER_COPY = `${FOLDER}0a1b2c3d-4e5f-4a6b-8c7d-998877665544.png`;
// Files that are not copies of the picker: none may be deleted.
const ELSEWHERE = [`${CACHE}Other/photo.jpg`, `${CACHE}photo.jpg`, 'file:///data/user/0/com.example/files/ImagePicker/photo.jpg'];
const ODD_NAME = `${FOLDER}%2e%2e%2fphoto.jpg`;
const IN_SUBFOLDER = `${FOLDER}sub/photo.jpg`;

beforeEach(() => {
  mockFiles.clear();
  mockKept.clear();
  mockBroken.clear();
  mockListing.from = '';
  mockListing.to = '';
  mockBareFolders.on = false;
  for (const path of [COPY, OTHER_COPY, ...ELSEWHERE]) mockFiles.add(path);
});

describe('discardPickedImage', () => {
  it('deletes the copy of the picker and answers true', async () => {
    await expect(discardPickedImage({ uri: COPY })).resolves.toBe(true);
    expect(mockFiles.has(COPY)).toBe(false);
    expect(mockFiles.has(OTHER_COPY)).toBe(true);
  });

  it('answers false, and deletes nothing, for a file of the device that is not a copy of the picker', async () => {
    mockFiles.add(ODD_NAME);
    for (const uri of [...ELSEWHERE, ODD_NAME]) {
      await expect(discardPickedImage({ uri })).resolves.toBe(false);
      expect(mockFiles.has(uri)).toBe(true);
    }
  });

  it('answers false when the delete fails', async () => {
    mockBroken.add(COPY);
    await expect(discardPickedImage({ uri: COPY })).resolves.toBe(false);
    expect(mockFiles.has(COPY)).toBe(true);
  });

  it('answers true when there is no file of the device to delete', async () => {
    await expect(discardPickedImage(null)).resolves.toBe(true);
    await expect(discardPickedImage({ uri: 'content://media/external/images/media/12' })).resolves.toBe(true);
    // A copy already gone.
    mockFiles.delete(COPY);
    await expect(discardPickedImage({ uri: COPY })).resolves.toBe(true);
  });

  it('answers false when the copy is still there after the delete', async () => {
    mockKept.add(COPY);
    await expect(discardPickedImage({ uri: COPY })).resolves.toBe(false);
    expect(mockFiles.has(COPY)).toBe(true);
  });
});

describe('clearPickedImages', () => {
  it('empties the folder of the picker and answers 0', async () => {
    expect(countPickedImages()).toBe(2);
    await expect(clearPickedImages()).resolves.toBe(0);
    expect(countPickedImages()).toBe(0);
  });

  it('never deletes a file outside the folder of the picker', async () => {
    await clearPickedImages();
    for (const path of ELSEWHERE) expect(mockFiles.has(path)).toBe(true);
  });

  it('leaves, and counts, what is not a simple copy of the picker', async () => {
    mockFiles.add(ODD_NAME);
    mockFiles.add(IN_SUBFOLDER);
    await expect(clearPickedImages()).resolves.toBe(2);
    expect(mockFiles.has(COPY)).toBe(false);
    expect(mockFiles.has(ODD_NAME)).toBe(true);
    expect(mockFiles.has(IN_SUBFOLDER)).toBe(true);
  });

  it('deletes the copies when the system lists them under another spelling of the same folder', async () => {
    // The folder is file:///data/..., and the system lists file:///private/data/...
    mockListing.from = 'file:///';
    mockListing.to = 'file:///private/';
    await expect(clearPickedImages()).resolves.toBe(0);
    expect(mockFiles.has(COPY)).toBe(false);
    expect(mockFiles.has(OTHER_COPY)).toBe(false);
    for (const path of ELSEWHERE) expect(mockFiles.has(path)).toBe(true);
  });

  it('leaves, and counts, an odd name and a subfolder under another spelling too', async () => {
    mockListing.from = 'file:///';
    mockListing.to = 'file:///private/';
    mockFiles.add(ODD_NAME);
    mockFiles.add(IN_SUBFOLDER);
    await expect(clearPickedImages()).resolves.toBe(2);
    expect(mockFiles.has(ODD_NAME)).toBe(true);
    expect(mockFiles.has(IN_SUBFOLDER)).toBe(true);
  });

  it('leaves a subfolder with a simple name, listed with no "/" at the end', async () => {
    // "a.b" looks like the name of a copy: only its kind, a folder, keeps it.
    const inSimpleFolder = `${FOLDER}a.b/photo.jpg`;
    mockFiles.add(inSimpleFolder);
    mockBareFolders.on = true;
    await expect(clearPickedImages()).resolves.toBe(1);
    expect(mockFiles.has(inSimpleFolder)).toBe(true);
    expect(mockFiles.has(COPY)).toBe(false);
    expect(mockFiles.has(OTHER_COPY)).toBe(false);
  });

  it('counts as left a copy whose delete fails, and deletes the others', async () => {
    mockBroken.add(COPY);
    await expect(clearPickedImages()).resolves.toBe(1);
    expect(mockFiles.has(COPY)).toBe(true);
    expect(mockFiles.has(OTHER_COPY)).toBe(false);
  });

  it('answers 0 when the folder does not exist', async () => {
    mockFiles.delete(COPY);
    mockFiles.delete(OTHER_COPY);
    await expect(clearPickedImages()).resolves.toBe(0);
  });
});
