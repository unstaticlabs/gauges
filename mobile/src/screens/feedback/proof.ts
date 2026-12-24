import type { AuthUser, LoginProvider } from '@/data';
import { t } from '@/i18n';

/**
 * What the sign-in proof (a Firebase ID token) tells the feedback endpoint
 * about the user, for the line "Proof that you are logged in". The form
 * reads it from the token itself, so that the line names what really
 * leaves the phone. It keeps this summary only, never the token.
 */
export interface ProofContents {
  /** Each login whose account number is in the proof, Google first. Empty for an account with no login. */
  logins: LoginProvider[];
  /** Each email address in the proof. */
  emails: string[];
  name: boolean;
  picture: boolean;
}

const PROVIDER_IDS: Record<LoginProvider, string> = { google: 'google.com', apple: 'apple.com' };
const PROVIDERS: LoginProvider[] = ['google', 'apple'];

/** Decodes base64url to text, as UTF-8. */
function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return decodeURIComponent(
    Array.from(binary, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
  );
}

const text = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null);
const texts = (value: unknown) => (Array.isArray(value) ? value.map(text).filter((v): v is string => v !== null) : []);

/**
 * Reads the claims of the token. It checks nothing: the endpoint verifies
 * the token. Gives `null` when the token is not readable.
 */
export function readProof(token: string): ProofContents | null {
  let claims: Record<string, unknown>;
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    claims = JSON.parse(decodeBase64Url(payload)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const firebase = (claims.firebase ?? {}) as { identities?: Record<string, unknown> };
  const identities = firebase.identities ?? {};
  const email = text(claims.email);
  return {
    logins: PROVIDERS.filter((provider) => texts(identities[PROVIDER_IDS[provider]]).length > 0),
    emails: [...new Set([...(email ? [email] : []), ...texts(identities.email)])],
    name: text(claims.name) !== null,
    picture: text(claims.picture) !== null,
  };
}

/**
 * What the line says before the form could read the token. It never names
 * less than the token can hold: each login of the user, each email of the
 * logins, a name, and a photo.
 */
export function guessProof(user: AuthUser | null): ProofContents {
  if (!user || user.isAnonymous || user.logins.length === 0) return { logins: [], emails: [], name: false, picture: false };
  return {
    logins: PROVIDERS.filter((provider) => user.logins.some((login) => login.provider === provider)),
    emails: [...new Set(user.logins.flatMap((login) => (login.email ? [login.email] : [])))],
    name: true,
    picture: true,
  };
}

/** Joins "a", "a and b", "a, b, and c". */
function joinList(parts: string[]): string {
  if (parts.length <= 2) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

/** The text of the line "Proof that you are logged in". It names only what the proof holds. */
export function proofText(proof: ProofContents): string {
  const p = t.feedback.proof;
  const names = proof.logins.map((login) => t.account.providers[login]);
  const parts = [
    ...(proof.emails.length > 0 ? [p.emails(joinList(proof.emails), proof.emails.length)] : []),
    ...(proof.name ? [p.name] : []),
    ...(proof.picture ? [p.picture] : []),
    ...names.map((login) => p.account(login)),
  ];
  if (parts.length === 0) return p.anonymous;
  return p.login(joinList(names), names.length, joinList(parts));
}
