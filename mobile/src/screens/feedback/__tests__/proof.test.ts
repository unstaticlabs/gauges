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
    expect(proof).toEqual({ logins: ['google'], emails: ['sam@example.com'], name: true, picture: true });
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

  it('an account with no login', () => {
    const proof = readProof(token(ANONYMOUS));
    expect(proof).toEqual({ logins: [], emails: [], name: false, picture: false });
    expect(proofText(proof!)).toMatch(/^Your user ID\. It always goes with your message/);
  });

  it('a linked login after an anonymous start', () => {
    const proof = readProof(token({ ...GOOGLE, firebase: { ...GOOGLE.firebase, sign_in_provider: 'anonymous' } }));
    expect(proof?.logins).toEqual(['google']);
  });

  it('a token with Google and Apple linked names both logins, both emails, and both account numbers', () => {
    const both = {
      ...GOOGLE,
      firebase: {
        identities: {
          email: ['sam@example.com', 'abc@privaterelay.appleid.com'],
          'google.com': ['demo-google-123'],
          'apple.com': ['demo-apple-456'],
        },
        sign_in_provider: 'google.com',
      },
    };
    const text = proofText(readProof(token(both))!);
    expect(text).toContain('what your Google and Apple logins share with Gauges');
    expect(text).toContain('sam@example.com');
    expect(text).toContain('abc@privaterelay.appleid.com');
    expect(text).toContain('your Google account number');
    expect(text).toContain('your Apple account number');
  });

  it('reads a name with accents', () => {
    expect(readProof(token(GOOGLE))?.name).toBe(true);
  });

  it.each(['', 'abc', 'a.b.c', 'a.!!!.c'])('gives null for a token that is not readable: %p', (value) => {
    expect(readProof(value)).toBeNull();
  });

  it('before the token is read, the guess never names less than the token can hold', () => {
    expect(guessProof(null).logins).toEqual([]);
    expect(guessProof({ uid: 'u', isAnonymous: true, logins: [], displayName: null }).logins).toEqual([]);
    const user = {
      uid: 'u',
      isAnonymous: false,
      logins: [
        { provider: 'apple' as const, email: 'abc@privaterelay.appleid.com' },
        { provider: 'google' as const, email: 'sam@example.com' },
      ],
      displayName: null,
    };
    const guess = guessProof(user);
    const both = readProof(
      token({
        ...GOOGLE,
        firebase: { identities: { email: ['sam@example.com'], 'google.com': ['g'], 'apple.com': ['a'] }, sign_in_provider: 'google.com' },
      }),
    )!;
    expect(guess.logins).toEqual(expect.arrayContaining(both.logins));
    expect(guess.emails).toEqual(expect.arrayContaining(both.emails));
    expect(guess.name || !both.name).toBe(true);
    expect(guess.picture || !both.picture).toBe(true);
    expect(proofText(guess)).toContain('your Google and Apple logins share');
  });
});
