/**
 * Sign-in proofs for the tests: unsigned tokens with the claims that the
 * Auth emulator (project demo-gauges) puts in a Firebase ID token.
 */

/** An unsigned token with these claims, as the Auth emulator makes them. */
export function token(claims: object): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.`;
}

/** The claims of a token, decoded with no check. */
export function claimsOf(proof: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(proof.split('.')[1], 'base64url').toString('utf8')) as Record<string, unknown>;
}

/**
 * A Google login, then an Apple login linked to it, on the Auth emulator:
 * the claims of the token after the link, as decoded. The emulator keeps
 * one address in the token, the one of the first login.
 */
export const GOOGLE_AND_APPLE = {
  name: 'Sam Démo',
  picture: 'https://example.com/sam.png',
  email: 'sam@example.com',
  email_verified: true,
  auth_time: 1798086223,
  user_id: 'iz4WXIAxwwbkvzD8MLaMeE7i5tCw',
  firebase: {
    identities: { email: ['sam@example.com'], 'google.com': ['demo-google-123'], 'apple.com': ['demo-apple-456'] },
    sign_in_provider: 'apple.com',
  },
  iat: 1798086223,
  exp: 1798089823,
  aud: 'demo-gauges',
  iss: 'https://securetoken.google.com/demo-gauges',
  sub: 'iz4WXIAxwwbkvzD8MLaMeE7i5tCw',
};
