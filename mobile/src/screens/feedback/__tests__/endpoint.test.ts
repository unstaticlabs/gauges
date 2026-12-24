import { feedbackUrl } from '@/data/config';

import { HelpSection } from '../HelpSection';

// The section takes the address as a prop here. The stub keeps the native
// Firebase client of `@/data` out of this test.
jest.mock('@/data', () => ({ FEEDBACK_URL: null }));

describe('the address of the feedback endpoint (https only)', () => {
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
    'takes http to this computer only, for tests: %s',
    (raw) => {
      expect(feedbackUrl(raw)).toBe(raw);
    },
  );

  it('refuses http to this computer in a release build', () => {
    for (const raw of ['http://localhost:8787/feedback', 'http://127.0.0.1:8787/feedback', 'http://[::1]:8787/feedback']) {
      expect(feedbackUrl(raw, { allowLocalHttp: false })).toBeNull();
    }
    expect(feedbackUrl('https://feedback.example.com/v1', { allowLocalHttp: false })).toBe('https://feedback.example.com/v1');
  });

  it('allows http to this computer only in a development build', () => {
    expect(__DEV__).toBe(true);
    expect(feedbackUrl('http://127.0.0.1:8787/feedback')).toBe('http://127.0.0.1:8787/feedback');
  });

  it('refuses http to a name that only starts like this computer', () => {
    expect(feedbackUrl('http://localhost.example.com/feedback')).toBeNull();
    expect(feedbackUrl('http://127.0.0.1.example.com/feedback')).toBeNull();
  });
});

describe('Settings without the address', () => {
  it('shows no "Help and feedback" section', () => {
    expect(HelpSection({ url: null })).toBeNull();
  });

  it('shows the section with an address', () => {
    expect(HelpSection({ url: 'https://feedback.example.com/feedback' })).not.toBeNull();
  });
});
