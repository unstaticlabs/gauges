import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * The checks of the feedback address for `deploy-web.mjs` and the release builds. The origin of
 * the address goes into the Content-Security-Policy of the website, so it
 * must hold only the characters of a host name and an optional port.
 */

/** The same host name test as for the auth domain, plus an optional port. */
const HOST = /^[a-z0-9.-]+(?::\d{1,5})?$/;

/**
 * Reads the feedback address. Gives `{ origin }` for the
 * Content-Security-Policy, or `{ error }`. The origin is in lower case and
 * leaves out the default port, as a browser compares it.
 */
export function feedbackOrigin(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { error: `"${raw}" is not an address.` };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { error: 'must be an https address with no user name or password.' };
  }
  // `URL` keeps characters such as ; * ' , in a host name: they could end
  // the directive or widen the rule.
  if (!HOST.test(parsed.host)) {
    return { error: `has the host "${parsed.host}", which is not a host name with an optional port.` };
  }
  return { origin: parsed.origin };
}

/**
 * `true` when the bundle holds the address as Expo writes it: the value of
 * the variable as it is, not its origin, which can differ in case or port.
 */
export function bundleHasFeedbackUrl(bundle, raw) {
  return [raw, raw.trim()].some((value) => value !== '' && bundle.includes(JSON.stringify(value).slice(1, -1)));
}

const FEEDBACK_VAR = 'EXPO_PUBLIC_FEEDBACK_URL';

/**
 * The feedback address that a release build of the project at `root` puts
 * into its bundle. It reads the env files with the loader of Expo itself
 * (`@expo/env`, in production mode), so that it sees what Expo sees: the
 * last line of a file, the `export` form, and `.env.production*`. A value
 * of the shell wins, also an empty one, as in Expo.
 */
export function releaseFeedbackUrl(root, systemEnv = process.env) {
  if (systemEnv[FEEDBACK_VAR] !== undefined) return systemEnv[FEEDBACK_VAR];
  const fromExpo = createRequire(createRequire(join(root, 'package.json')).resolve('expo/package.json'));
  const { parseProjectEnv } = fromExpo('@expo/env');
  const { env } = parseProjectEnv(root, { mode: 'production', silent: true, systemEnv });
  return env[FEEDBACK_VAR] ?? '';
}

/**
 * Checks the feedback address of a release build: empty, or https with a
 * plain host name. Gives the reason of a refusal, or `null`.
 */
export function releaseFeedbackProblem(raw) {
  const value = raw.trim();
  if (!value) return null;
  const checked = feedbackOrigin(value);
  return checked.error ? `${FEEDBACK_VAR} must be an https address in a release build: ${value} ${checked.error}` : null;
}

// `node scripts/feedback-origin.mjs --release-check`, run in mobile/ by the
// build scripts: it stops with a message when the address is not fit for a
// release build. The app itself also refuses http in a release build.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === '--release-check') {
  const problem = releaseFeedbackProblem(releaseFeedbackUrl(process.cwd()));
  if (problem) {
    process.stderr.write(`\nSTOP: ${problem}\n`);
    process.exit(1);
  }
}
