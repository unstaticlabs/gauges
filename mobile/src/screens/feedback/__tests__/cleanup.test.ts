/**
 * What the feedback form deletes of a screenshot, on a fake device: the
 * real delete functions (`discardImage.ts`) over a fake file system.
 */
import { screenshotCleanup } from '../cleanup';
import type { ScreenshotDraft } from '../markup';

const FOLDER = 'file:///data/user/0/com.example/cache/ImagePicker/';
const PICKED = `${FOLDER}5f0c2d1e-4b3a-4c2d-9e8f-112233445566.jpg`;
const LEFT_BY_A_CRASH = `${FOLDER}0a1b2c3d-4e5f-4a6b-8c7d-998877665544.png`;

const mockFiles = new Set<string>();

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
      if (!mockFiles.delete(this.uri)) throw new Error('No such file');
    }
  }
  class Directory {
    readonly uri: string;
    constructor(path: string) {
      this.uri = path;
    }
    get exists() {
      return [...mockFiles].some((path) => path.startsWith(this.uri));
    }
    list() {
      return [...mockFiles].filter((path) => path.startsWith(this.uri)).map((path) => new File(path));
    }
  }
  return { File, Directory, Paths: { cache: { uri: 'file:///data/user/0/com.example/cache/' } } };
});

const SCREENSHOT: ScreenshotDraft = { image: { uri: PICKED, width: 1170, height: 2532 }, marks: [] };

beforeEach(() => {
  mockFiles.clear();
  mockFiles.add(PICKED);
  mockFiles.add(LEFT_BY_A_CRASH);
});

describe('the copy of the picked image', () => {
  it('the form opens: the folder of the picker is emptied', async () => {
    await expect(screenshotCleanup.opened()).resolves.toBe(0);
    expect(mockFiles.size).toBe(0);
  });

  it('the form closes, or the message is sent: the copy of its image goes, and only it', async () => {
    await expect(screenshotCleanup.left(SCREENSHOT)).resolves.toBe(true);
    expect(mockFiles.has(PICKED)).toBe(false);
    expect(mockFiles.has(LEFT_BY_A_CRASH)).toBe(true);
  });

  it('the form closes with no screenshot: nothing goes', async () => {
    await expect(screenshotCleanup.left(null)).resolves.toBe(true);
    expect(mockFiles.size).toBe(2);
  });
});
