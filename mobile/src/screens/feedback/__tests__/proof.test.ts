import { guessProof, proofText, readProof } from '../proof';

/** An unsigned token with these claims, as the Auth emulator makes them. */
function token(claims: object): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.`;
}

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

describe('the line "Proof that you are logged in" names what the proof holds', () => {
  it('a Google login with a name and a photo', () => {
    const proof = readProof(token(GOOGLE));
    expect(proof).toEqual({ provider: 'google', email: 'sam@example.com', name: true, picture: true, providerAccount: true });
    expect(proofText(proof!)).toBe(
      'Your user ID, and what your Google login shares with Gauges: your email address (sam@example.com), your name, a link to your profile photo, and your Google account number. It always goes with your message, so that we know it comes from the app and can limit how many messages an account sends.',
    );
  });

  it('leaves out what the proof does not hold', () => {
    const { name: _name, picture: _picture, ...rest } = GOOGLE;
    const text = proofText(readProof(token({ ...rest, firebase: { ...GOOGLE.firebase, sign_in_provider: 'apple.com', identities: { 'apple.com': ['demo-apple'] } } }))!);
    expect(text).toContain('what your Apple login shares with Gauges: your email address (sam@example.com) and your Apple account number.');
    expect(text).not.toContain('your name');
    expect(text).not.toContain('photo');
  });

  it('only an email: the short version', () => {
    const text = proofText({ provider: 'apple', email: 'abc@privaterelay.appleid.com', name: false, picture: false, providerAccount: false });
    expect(text).toMatch(/^Your user ID and the email address of your Apple login: abc@privaterelay\.appleid\.com\./);
  });

  it('an account with no login', () => {
    const proof = readProof(token(ANONYMOUS));
    expect(proof?.provider).toBeNull();
    expect(proofText(proof!)).toMatch(/^Your user ID\. It always goes with your message/);
  });

  it('a linked login after an anonymous start', () => {
    const proof = readProof(token({ ...GOOGLE, firebase: { ...GOOGLE.firebase, sign_in_provider: 'anonymous' } }));
    expect(proof?.provider).toBe('google');
  });

  it('reads a name with accents', () => {
    expect(readProof(token(GOOGLE))?.name).toBe(true);
  });

  it.each(['', 'abc', 'a.b.c', 'a.!!!.c'])('gives null for a token that is not readable: %p', (value) => {
    expect(readProof(value)).toBeNull();
  });

  it('guesses from the session user before the token is read', () => {
    expect(guessProof(null).provider).toBeNull();
    expect(guessProof({ uid: 'u', isAnonymous: true, logins: [], displayName: null }).provider).toBeNull();
    const guess = guessProof({ uid: 'u', isAnonymous: false, logins: [{ provider: 'google', email: 'sam@example.com' }], displayName: 'Sam' });
    expect(guess).toEqual({ provider: 'google', email: 'sam@example.com', name: true, picture: false, providerAccount: true });
  });
});
