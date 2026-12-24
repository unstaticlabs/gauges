import type { AuthUser, LoginProvider } from '@/data';
import { t } from '@/i18n';

/**
 * What the sign-in proof (a Firebase ID token) tells the feedback endpoint
 * about the user, for the line "Proof that you are logged in". The form
 * reads it from the token itself, so that the line names what really
 * leaves the phone. It keeps this summary only, never the token.
 *
 * Before the form could read the token (offline with an old token), the
 * line is an estimate from the session: it names all that each login can
 * share, so that it never names less than the proof that leaves.
 */
export interface ProofContents {
  /** `token`: read from the token. `estimate`: from the session, before the token is read. */
  source: 'token' | 'estimate';
  /** The Google and Apple logins of the proof, Google first. */
  logins: LoginProvider[];
  /** Each address of the proof, once (the case is ignored). */
  emails: string[];
  /** Estimate only: an address that the session does not know. */
  unknownEmail: boolean;
  name: boolean;
  picture: boolean;
  /** The logins whose account number the proof holds, Google first. */
  accounts: LoginProvider[];
}

/** The logins in the order of the line: Google, then Apple. */
const LOGIN_ORDER: readonly LoginProvider[] = ['google', 'apple'];
const PROVIDER_IDS: Record<LoginProvider, string> = { google: 'google.com', apple: 'apple.com' };

/** Decodes base64url to text, as UTF-8. */
function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return decodeURIComponent(
    Array.from(binary, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
  );
}

const text = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null);

/** Each address once, the case ignored, in the order given. */
function uniqueEmails(values: unknown[]): string[] {
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const value of values) {
    const email = text(value);
    if (!email || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    emails.push(email);
  }
  return emails;
}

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
  if (typeof claims !== 'object' || claims === null) return null;
  const firebase = (claims.firebase ?? {}) as { sign_in_provider?: unknown; identities?: Record<string, unknown> };
  const identities = firebase.identities ?? {};
  const hasAccount = (provider: LoginProvider) => {
    const ids = identities[PROVIDER_IDS[provider]];
    return Array.isArray(ids) && ids.length > 0;
  };
  const listed = Array.isArray(identities.email) ? identities.email : [];
  return {
    source: 'token',
    logins: LOGIN_ORDER.filter((provider) => hasAccount(provider) || firebase.sign_in_provider === PROVIDER_IDS[provider]),
    emails: uniqueEmails([claims.email, ...listed]),
    unknownEmail: false,
    name: text(claims.name) !== null,
    picture: text(claims.picture) !== null,
    accounts: LOGIN_ORDER.filter(hasAccount),
  };
}

/** The proof of an anonymous account: the user ID only. */
const USER_ID_ONLY: ProofContents = {
  source: 'estimate',
  logins: [],
  emails: [],
  unknownEmail: false,
  name: false,
  picture: false,
  accounts: [],
};

/**
 * The estimate from the user of the session, for the time before the form
 * could read the token. It names all that each login can share: each
 * login, each address that the session knows (or "the email address of
 * each login"), the name, the photo, and each account number.
 */
export function guessProof(user: AuthUser | null): ProofContents {
  if (!user || user.isAnonymous) return USER_ID_ONLY;
  const logins = LOGIN_ORDER.filter((provider) => user.logins.some((login) => login.provider === provider));
  const ordered = logins.flatMap((provider) => user.logins.filter((login) => login.provider === provider));
  return {
    source: 'estimate',
    logins,
    emails: uniqueEmails(ordered.map((login) => login.email)),
    unknownEmail: logins.length === 0 || ordered.some((login) => !login.email),
    name: true,
    picture: true,
    accounts: logins,
  };
}

/**
 * The proof that the line shows: the one read from the token once the form
 * read it (when it opens, or at Send), else the estimate.
 */
export function shownProof(read: ProofContents | null, user: AuthUser | null): ProofContents {
  return read ?? guessProof(user);
}

/** Joins "a", "a and b", "a, b, and c". */
function joinList(parts: string[]): string {
  if (parts.length <= 2) return parts.join(' and ');
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

const loginNames = (logins: LoginProvider[]) => joinList(logins.map((provider) => t.account.providers[provider]));

/** The title of the line: "logged in" only with a Google or an Apple login. */
export function proofTitle(proof: ProofContents): string {
  return proof.logins.length > 0 ? t.feedback.item.proof : t.feedback.item.proofNoLogin;
}

/** The text of the line. It names all that the proof holds, or can hold before it is read. */
export function proofText(proof: ProofContents): string {
  const p = t.feedback.proof;
  let emailPart: string | null = null;
  if (proof.unknownEmail) emailPart = proof.logins.length > 0 ? p.eachLoginEmail : p.someEmail;
  else if (proof.emails.length > 0) emailPart = p.emails(proof.emails.length, joinList(proof.emails));
  const parts = [
    ...(emailPart ? [emailPart] : []),
    ...(proof.name ? [p.name] : []),
    ...(proof.picture ? [p.picture] : []),
    ...(proof.accounts.length > 0 ? [p.accounts(proof.accounts.length, loginNames(proof.accounts))] : []),
  ];
  // A proof with nothing but the user ID.
  if (parts.length === 0) return p.anonymous;
  const can = proof.source === 'estimate';
  const who = proof.logins.length === 0 ? p.account(can) : p.logins(proof.logins.length, loginNames(proof.logins), can);
  return p.line(who, joinList(parts));
}
