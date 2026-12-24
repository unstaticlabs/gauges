import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The checks of the feedback address for `deploy-web.mjs`, and the address
 * that a release build holds, for `build-ios.sh` and `build-android.sh`.
 * The origin of the address goes into the Content-Security-Policy of the
 * website, so it must hold only the characters of a host name and an
 * optional port.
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
 * into the app. It reads the env files with the loader of the Expo CLI
 * (`@expo/env`, in production mode), so it sees what the build sees: each
 * `.env*` file of a release build, the last value of a key written twice,
 * the `export` form, and spaces around "=". A value of the shell wins,
 * also an empty one, as in Expo.
 */
export function releaseFeedbackUrl(root, systemEnv = process.env) {
  if (systemEnv[FEEDBACK_VAR] !== undefined) return systemEnv[FEEDBACK_VAR].trim();
  const fromProject = createRequire(join(root, 'package.json'));
  const fromExpo = createRequire(fromProject.resolve('expo/package.json'));
  const fromCli = createRequire(fromExpo.resolve('@expo/cli/package.json'));
  const { parseProjectEnv } = fromCli('@expo/env');
  const { env } = parseProjectEnv(root, { mode: 'production', silent: true, systemEnv });
  return (env[FEEDBACK_VAR] ?? '').trim();
}

/**
 * `true` when Node runs this file itself, not a script that imports it.
 * Node gives this module its real path, with no link in it, but keeps the
 * path of the command line as it was typed: compare the real paths, so
 * that a link to the scripts folder still runs the reader.
 */
function isCommandLine() {
  return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
}

// `node scripts/feedback-origin.mjs --release-url`, run in mobile/ by the
// release builds: prints the address that the build will hold, or nothing.
if (process.argv[2] === '--release-url' && isCommandLine()) {
  process.stdout.write(releaseFeedbackUrl(process.cwd()));
}
