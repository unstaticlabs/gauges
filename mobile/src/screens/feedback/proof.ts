import type { AuthUser, LoginProvider } from '@/data';
import { t } from '@/i18n';

/**
 * What the sign-in proof (a Firebase ID token) tells the feedback endpoint
 * about the user, for the line "Proof that you are logged in". The form
 * reads it from the token itself, so that the line names what really
 * leaves the phone. It keeps this summary only, never the token.
 */
export interface ProofContents {
  /** The login whose data is in the proof, or `null` for an account with no login. */
  provider: LoginProvider | null;
  email: string | null;
  name: boolean;
  picture: boolean;
  /** `true` when the proof holds the account number of the Google or Apple login. */
  providerAccount: boolean;
}

const PROVIDER_IDS: Record<string, LoginProvider> = { 'google.com': 'google', 'apple.com': 'apple' };

/** Decodes base64url to text, as UTF-8. */
function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return decodeURIComponent(
    Array.from(binary, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
  );
}

const text = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null);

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
  const firebase = (claims.firebase ?? {}) as { sign_in_provider?: unknown; identities?: Record<string, unknown> };
  const identities = firebase.identities ?? {};
  const signIn = typeof firebase.sign_in_provider === 'string' ? PROVIDER_IDS[firebase.sign_in_provider] : undefined;
  const linked = Object.keys(identities)
    .map((id) => PROVIDER_IDS[id])
    .filter((p): p is LoginProvider => p !== undefined);
  const provider = signIn ?? linked[0] ?? null;
  const accounts = provider ? identities[provider === 'google' ? 'google.com' : 'apple.com'] : undefined;
  return {
    provider,
    email: text(claims.email),
    name: text(claims.name) !== null,
    picture: text(claims.picture) !== null,
    providerAccount: Array.isArray(accounts) && accounts.length > 0,
  };
}

/**
 * A guess from the user of the session, for the time before the form could
 * read the token. It names the email and the name of the first login, and
 * the account number that each login has.
 */
export function guessProof(user: AuthUser | null): ProofContents {
  const login = user?.logins[0];
  if (!user || user.isAnonymous || !login) {
    return { provider: null, email: null, name: false, picture: false, providerAccount: false };
  }
  return { provider: login.provider, email: login.email, name: user.displayName !== null, picture: false, providerAccount: true };
}

/** Joins "a", "a and b", "a, b, and c". */
function joinList(parts: string[]): string {
  if (parts.length <= 2) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

/** The text of the line "Proof that you are logged in". It names only what the proof holds. */
export function proofText(proof: ProofContents): string {
  const p = t.feedback.proof;
  if (!proof.provider) return p.anonymous;
  const login = t.account.providers[proof.provider];
  const onlyEmail = proof.email !== null && !proof.name && !proof.picture && !proof.providerAccount;
  if (onlyEmail) return p.emailOnly(login, proof.email!);
  const parts = [
    ...(proof.email ? [p.email(proof.email)] : []),
    ...(proof.name ? [p.name] : []),
    ...(proof.picture ? [p.picture] : []),
    ...(proof.providerAccount ? [p.account(login)] : []),
  ];
  return parts.length === 0 ? p.anonymous : p.login(login, joinList(parts));
}
