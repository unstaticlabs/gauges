// Tests for the check of the feedback address in `deploy-web.mjs`. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { bundleHasFeedbackUrl, feedbackOrigin } from '../feedback-origin.mjs';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');

test('gives the origin for the Content-Security-Policy', () => {
  assert.deepEqual(feedbackOrigin('https://feedback.example.com/v1/feedback'), { origin: 'https://feedback.example.com' });
  assert.deepEqual(feedbackOrigin('https://feedback.example.com:8443/feedback'), { origin: 'https://feedback.example.com:8443' });
  // Upper case and the default port are the same origin.
  assert.deepEqual(feedbackOrigin('https://Feedback.Example.com/feedback'), { origin: 'https://feedback.example.com' });
  assert.deepEqual(feedbackOrigin('https://feedback.example.com:443/feedback'), { origin: 'https://feedback.example.com' });
  // A name with accents becomes its ASCII form.
  assert.deepEqual(feedbackOrigin('https://bücher.example/feedback'), { origin: 'https://xn--bcher-kva.example' });
});

test('refuses an origin with a character that could change the Content-Security-Policy', () => {
  for (const raw of [
    'https://x;sandbox/',
    'https://*.example.com/feedback',
    "https://ex'ample.com/feedback",
    'https://a,b.example.com/feedback',
    'https://a!b.example.com/feedback',
    'https://a$b.example.com/feedback',
    'https://[::1]/feedback',
  ]) {
    assert.ok(feedbackOrigin(raw).error, `accepted ${raw}`);
  }
});

test('refuses an address that is not https, or that has a user name or a password', () => {
  for (const raw of ['http://feedback.example.com/', 'https://user:pass@feedback.example.com/', 'feedback.example.com', '']) {
    assert.ok(feedbackOrigin(raw).error, `accepted ${raw}`);
  }
});

test('finds the address in the bundle as Expo writes it, also with upper case or :443', () => {
  for (const raw of [
    'https://feedback.example.com/feedback',
    'https://Feedback.Example.com/feedback',
    'https://feedback.example.com:443/feedback',
  ]) {
    const bundle = `var FEEDBACK = ${JSON.stringify(raw)};`;
    assert.ok(bundleHasFeedbackUrl(bundle, raw), `missed ${raw}`);
  }
  assert.ok(!bundleHasFeedbackUrl('var FEEDBACK = undefined;', 'https://feedback.example.com/feedback'));
});

/** The temporary folders of the tests. They go away at the end. */
const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

const URL_LINE = 'EXPO_PUBLIC_FEEDBACK_URL=http://127.0.0.1:8787/feedback';

/**
 * Makes a project with the reader in `mobile/scripts/` and an address in
 * `.env.local`. With `linked`, `mobile/scripts` is a link to the folder
 * that holds the reader.
 */
function project({ linked = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'feedback-origin-'));
  roots.push(root);
  const mobile = join(root, 'mobile');
  mkdirSync(mobile);
  const scripts = linked ? join(root, 'shared-scripts') : join(mobile, 'scripts');
  mkdirSync(scripts);
  if (linked) symlinkSync(scripts, join(mobile, 'scripts'));
  copyFileSync(join(SCRIPTS, 'feedback-origin.mjs'), join(scripts, 'feedback-origin.mjs'));
  symlinkSync(join(SCRIPTS, '..', 'node_modules'), join(mobile, 'node_modules'));
  writeFileSync(join(mobile, 'package.json'), '{}');
  writeFileSync(join(mobile, '.env.local'), `${URL_LINE}\n`);
  return mobile;
}

/** Runs `node <file> --release-url` in `cwd`, with no EXPO_PUBLIC_* value from the shell. */
function releaseUrl(cwd, file) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('EXPO_PUBLIC_')));
  return spawnSync(process.execPath, [file, '--release-url'], { cwd, env, encoding: 'utf8' });
}

test('--release-url prints the address of the release build, also when the scripts folder is a link', () => {
  for (const linked of [false, true]) {
    const mobile = project({ linked });
    const { status, stdout, stderr } = releaseUrl(mobile, join('scripts', 'feedback-origin.mjs'));
    assert.equal(status, 0, stderr);
    assert.equal(stdout, 'http://127.0.0.1:8787/feedback', `linked: ${linked}`);
  }
});

test('prints nothing when another script imports it and gets --release-url', () => {
  const mobile = project();
  writeFileSync(join(mobile, 'scripts', 'other.mjs'), "import './feedback-origin.mjs';\n");
  const { status, stdout, stderr } = releaseUrl(mobile, join('scripts', 'other.mjs'));
  assert.equal(status, 0, stderr);
  assert.equal(stdout, '');
});
