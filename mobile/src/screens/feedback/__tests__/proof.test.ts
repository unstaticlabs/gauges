import type { AuthUser } from '@/data';

import { GOOGLE_AND_APPLE, token } from '../__testSupport__/proofTokens';
import { guessProof, proofText, proofTitle, readProof } from '../proof';

const END = 'It always goes with your message, so that we know it comes from the app and can limit how many messages an account sends.';

// The claims of tokens from the Auth emulator (project demo-gauges).
const GOOGLE = {
  name: 'Sam Démo',
  picture: 'https://example.com/sam.png',
  email: 'sam@example.com',
  email_verified: true,
  user_id: 'demo-uid',
  firebase: { identities: { email: ['sam@example.com'], 'google.com': ['demo-google-123'] }, sign_in_provider: 'google.com' },
  aud: 'demo-gauges',
  sub: 'demo-uid',
};
const ANONYMOUS = {
  provider_id: 'anonymous',
  user_id: 'demo-uid',
  firebase: { identities: {}, sign_in_provider: 'anonymous' },
  sub: 'demo-uid',
};

const textOf = (claims: object) => proofText(readProof(token(claims))!);

describe('the line "Proof that you are logged in" names what the proof holds', () => {
  it('a Google login with a name and a photo', () => {
    expect(textOf(GOOGLE)).toBe(
      `Your user ID, and what your Google login shares with Gauges: your email address (sam@example.com), your name, a link to your profile photo, and your Google account number. ${END}`,
    );
  });

  it('a Google and an Apple login, from a token of the Auth emulator: both logins and both account numbers', () => {
    expect(textOf(GOOGLE_AND_APPLE)).toBe(
      `Your user ID, and what your Google and Apple logins share with Gauges: your email address (sam@example.com), your name, a link to your profile photo, and your Google and Apple account numbers. ${END}`,
    );
  });

  it('each address of the proof, once, with the case ignored', () => {
    const claims = {
      ...GOOGLE_AND_APPLE,
      firebase: {
        ...GOOGLE_AND_APPLE.firebase,
        identities: {
          ...GOOGLE_AND_APPLE.firebase.identities,
          email: ['Sam@Example.com', 'k7p2x9@privaterelay.appleid.com'],
        },
      },
    };
    expect(textOf(claims)).toBe(
      `Your user ID, and what your Google and Apple logins share with Gauges: your email addresses (sam@example.com and k7p2x9@privaterelay.appleid.com), your name, a link to your profile photo, and your Google and Apple account numbers. ${END}`,
    );
  });

  it('three addresses', () => {
    const claims = { ...GOOGLE, firebase: { ...GOOGLE.firebase, identities: { ...GOOGLE.firebase.identities, email: ['a@example.com', 'b@example.com'] } } };
    expect(textOf(claims)).toContain('your email addresses (sam@example.com, a@example.com, and b@example.com)');
  });

  it('leaves out what the proof does not hold', () => {
    const { name: _name, picture: _picture, ...rest } = GOOGLE;
    const text = textOf({ ...rest, firebase: { ...GOOGLE.firebase, sign_in_provider: 'apple.com', identities: { 'apple.com': ['demo-apple'] } } });
    expect(text).toContain('what your Apple login shares with Gauges: your email address (sam@example.com) and your Apple account number.');
    expect(text).not.toContain('your name');
    expect(text).not.toContain('photo');
  });

  it('only an email: the same model', () => {
    const text = textOf({ email: 'sam@example.com', firebase: { sign_in_provider: 'google.com' }, sub: 'u' });
    expect(text).toBe(`Your user ID, and what your Google login shares with Gauges: your email address (sam@example.com). ${END}`);
  });

  it.each([
    ['an email', { email: 'sam@example.com' }, 'your email address (sam@example.com)'],
    ['a name', { name: 'Sam' }, 'your name'],
    ['a photo', { picture: 'https://example.com/p.png' }, 'a link to your profile photo'],
  ])('%s with no known login: "your account shares", never the user ID alone', (_name, claims, part) => {
    const text = textOf({ ...claims, firebase: { identities: {}, sign_in_provider: 'password' }, sub: 'u' });
    expect(text).toBe(`Your user ID, and what your account shares with Gauges: ${part}. ${END}`);
  });

  it('an account with no login', () => {
    expect(textOf(ANONYMOUS)).toBe(`Your user ID. ${END}`);
  });

  it('a linked login after an anonymous start', () => {
    expect(textOf({ ...GOOGLE, firebase: { ...GOOGLE.firebase, sign_in_provider: 'anonymous' } })).toContain('your Google login shares');
  });

  it.each(['', 'abc', 'a.b.c', 'a.!!!.c'])('gives null for a token that is not readable: %p', (value) => {
    expect(readProof(value)).toBeNull();
  });
});

describe('the title of the line', () => {
  it('says "logged in" only with a Google or an Apple login', () => {
    expect(proofTitle(readProof(token(GOOGLE))!)).toBe('Proof that you are logged in');
    expect(proofTitle(readProof(token(ANONYMOUS))!)).toBe('Proof that it comes from the app');
    expect(proofTitle(guessProof({ uid: 'u', isAnonymous: true, logins: [], displayName: null }))).toBe('Proof that it comes from the app');
  });
});

describe('before the proof is read, the line names all that each login can share', () => {
  const user = (logins: AuthUser['logins'], isAnonymous = false): AuthUser => ({ uid: 'u', isAnonymous, logins, displayName: null });

  it('a Google login', () => {
    expect(proofText(guessProof(user([{ provider: 'google', email: 'sam@example.com' }])))).toBe(
      `Your user ID, and what your Google login can share with Gauges: your email address (sam@example.com), your name, a link to your profile photo, and your Google account number. ${END}`,
    );
  });

  it('a Google and an Apple login, in this order', () => {
    const guess = guessProof(
      user([
        { provider: 'apple', email: 'k7p2x9@privaterelay.appleid.com' },
        { provider: 'google', email: 'sam@example.com' },
      ]),
    );
    expect(proofText(guess)).toBe(
      `Your user ID, and what your Google and Apple logins can share with Gauges: your email addresses (sam@example.com and k7p2x9@privaterelay.appleid.com), your name, a link to your profile photo, and your Google and Apple account numbers. ${END}`,
    );
  });

  it('a login with no known address', () => {
    expect(proofText(guessProof(user([{ provider: 'apple', email: null }])))).toBe(
      `Your user ID, and what your Apple login can share with Gauges: the email address of each login, your name, a link to your profile photo, and your Apple account number. ${END}`,
    );
  });

  it('an account that is not anonymous and has no known login: never the anonymous line', () => {
    expect(proofText(guessProof(user([])))).toBe(
      `Your user ID, and what your account can share with Gauges: your email address, your name, and a link to your profile photo. ${END}`,
    );
  });

  it('an anonymous account, or no user', () => {
    expect(proofText(guessProof(user([], true)))).toBe(`Your user ID. ${END}`);
    expect(proofText(guessProof(null))).toBe(`Your user ID. ${END}`);
  });
});
