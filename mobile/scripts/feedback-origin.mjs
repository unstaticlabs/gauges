/**
 * The checks of the feedback address for `deploy-web.mjs`. The origin of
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
