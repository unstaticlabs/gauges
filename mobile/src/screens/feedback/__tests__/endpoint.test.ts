import { feedbackUrl } from '@/data/config';

import { HelpSection } from '../HelpSection';

// The section takes the address as a prop here. The stub keeps the native
// Firebase client of `@/data` out of this test.
jest.mock('@/data', () => ({ FEEDBACK_URL: null }));

describe('the address of the feedback endpoint (AC5, https only)', () => {
  it.each([undefined, '', '   '])('no address (%p): no feedback', (raw) => {
    expect(feedbackUrl(raw)).toBeNull();
  });

  it('takes an https address', () => {
    expect(feedbackUrl('https://feedback.example.com/v1/feedback')).toBe('https://feedback.example.com/v1/feedback');
    expect(feedbackUrl(' https://feedback.example.com/x ')).toBe('https://feedback.example.com/x');
  });

  it.each([
    'http://feedback.example.com/v1/feedback',
    'http://192.168.1.20:8787/feedback',
    'ftp://feedback.example.com/',
    'https://user:secret@feedback.example.com/',
    'feedback.example.com',
    'not a url',
  ])('refuses %s', (raw) => {
    expect(feedbackUrl(raw)).toBeNull();
  });

  it.each(['http://localhost:8787/feedback', 'http://127.0.0.1:8787/feedback', 'http://[::1]:8787/feedback'])(
    'takes http to this computer only, for tests, in a development build: %s',
    (raw) => {
      expect(__DEV__).toBe(true);
      expect(feedbackUrl(raw)).toBe(raw);
    },
  );

  it('refuses http to a name that only starts like this computer', () => {
    expect(feedbackUrl('http://localhost.example.com/feedback')).toBeNull();
    expect(feedbackUrl('http://127.0.0.1.example.com/feedback')).toBeNull();
  });
});

describe('the address of the feedback endpoint in a release build', () => {
  // Metro sets `__DEV__` to false in a release build, on iOS, Android, and the web.
  const globals = globalThis as { __DEV__?: boolean };
  let before: boolean | undefined;
  beforeEach(() => {
    before = globals.__DEV__;
    globals.__DEV__ = false;
  });
  afterEach(() => {
    globals.__DEV__ = before;
  });

  it.each(['http://localhost:8787/feedback', 'http://127.0.0.1:8787/feedback', 'http://[::1]:8787/feedback'])(
    'refuses http, also to this computer: %s',
    (raw) => {
      expect(feedbackUrl(raw)).toBeNull();
    },
  );

  it('takes an https address', () => {
    expect(feedbackUrl('https://feedback.example.com/v1/feedback')).toBe('https://feedback.example.com/v1/feedback');
  });
});

describe('Settings without the address (AC5)', () => {
  it('shows no "Help and feedback" section', () => {
    expect(HelpSection({ url: null })).toBeNull();
  });

  it('shows the section with an address', () => {
    expect(HelpSection({ url: 'https://feedback.example.com/feedback' })).not.toBeNull();
  });
});
