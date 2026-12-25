/**
 * The web version of `discardPickedImage` (`discardImage.web.ts`): the
 * browser gives the picked file a temporary address (`blob:`), and the
 * form frees it so the page lets go of the file. The tests load the web
 * file by its name: Jest runs the phone versions by default.
 */
import { discardPickedImage } from '../discardImage.web';

let revoke: jest.SpyInstance;

beforeEach(() => {
  revoke = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  revoke.mockRestore();
});

describe('the temporary address of a picked image, on the web', () => {
  it('a `blob:` address is freed once, and nothing of the file stays', async () => {
    const uri = 'blob:http://localhost:8081/0f6c1d2e-0000-4000-8000-000000000001';
    expect(await discardPickedImage({ uri })).toBe(true);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith(uri);
  });

  it('another address frees nothing', async () => {
    expect(await discardPickedImage({ uri: 'data:image/jpeg;base64,AAAA' })).toBe(true);
    expect(await discardPickedImage({ uri: 'https://example.com/demo.jpg' })).toBe(true);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('no image frees nothing', async () => {
    expect(await discardPickedImage(null)).toBe(true);
    expect(await discardPickedImage(undefined)).toBe(true);
    expect(revoke).not.toHaveBeenCalled();
  });
});
