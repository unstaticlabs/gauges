// Tests for scripts/deploy-web.mjs. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
//
// Each test copies the script and its helpers into a new temporary folder
// with a fake config and fake pages, and puts a stand-in for npx first on
// PATH. The stand-in records its arguments and builds nothing, so the tests
// never build or deploy, and they never read a real .env.local.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['deploy-web.mjs', 'feedback-origin.mjs', 'static-pages.mjs'];

/** The temporary folders of the tests. They go away at the end. */
const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

const ENV_LOCAL = [
  'EXPO_PUBLIC_FIREBASE_API_KEY=key',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=example-project.firebaseapp.com',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID=example-project',
  'EXPO_PUBLIC_FIREBASE_APP_ID=1:2:web:3',
  'EXPO_PUBLIC_WEBSITE_URL=https://gauges.example.com',
];

const HOSTING = JSON.stringify({
  hosting: { headers: [{ source: '**', headers: [{ key: 'CSP', value: 'https://${FIREBASE_AUTH_DOMAIN}${FEEDBACK_ORIGIN}' }] }] },
});

const page = (body) =>
  `<!doctype html>\n<html lang="en">\n<head>\n<meta name="gauges-static-page" content="legal">\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

/**
 * Makes a folder with the script, a fake config, the given pages, and the
 * stand-in npx. `envFiles` adds lines to env files, for example
 * `{ '.env.local': ['EXPO_PUBLIC_FEEDBACK_URL=...'] }`.
 */
function setup(pages, envFiles = {}) {
  const root = mkdtempSync(join(tmpdir(), 'deploy-web-'));
  roots.push(root);
  const mobile = join(root, 'mobile');
  mkdirSync(join(mobile, 'scripts'), { recursive: true });
  for (const name of FILES) copyFileSync(join(SCRIPTS, name), join(mobile, 'scripts', name));
  // The script reads the feedback address with the loader of Expo.
  symlinkSync(join(SCRIPTS, '..', 'node_modules'), join(mobile, 'node_modules'));
  mkdirSync(join(mobile, 'public'));
  for (const [name, body] of Object.entries(pages)) writeFileSync(join(mobile, 'public', name), page(body));
  const files = { ...envFiles, '.env.local': [...ENV_LOCAL, ...(envFiles['.env.local'] ?? [])] };
  for (const [name, lines] of Object.entries(files)) writeFileSync(join(mobile, name), `${lines.join('\n')}\n`);
  writeFileSync(join(mobile, '.firebaserc'), JSON.stringify({ projects: { default: 'example-project' } }));
  writeFileSync(join(mobile, 'firebase.json'), HOSTING);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), '#!/bin/sh\necho "npx $*" >> "$FAKE_LOG"\nexit 1\n');
  chmodSync(join(bin, 'npx'), 0o755);
  return { mobile, bin, log: join(root, 'tools.log') };
}

function run(ctx, args = []) {
  // The config comes from the fake .env.local only, not from the shell of the person who runs the tests.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('EXPO_PUBLIC_')));
  const result = spawnSync(process.execPath, [join(ctx.mobile, 'scripts', 'deploy-web.mjs'), ...args], {
    encoding: 'utf8',
    env: { ...env, PATH: `${ctx.bin}:${process.env.PATH}`, FAKE_LOG: ctx.log },
  });
  const calls = existsSync(ctx.log) ? readFileSync(ctx.log, 'utf8').trim().split('\n') : [];
  return { status: result.status, out: `${result.stdout}${result.stderr}`, calls };
}

const HOST_MARK = '[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION]';
const DATE_MARK = '[DATE OF PUBLICATION: TO BE SET WHEN PUBLISHED]';

for (const args of [[], ['--deploy']]) {
  test(`refuses to build or publish while a page holds a mark to fill in (${args.join(' ') || 'build only'})`, () => {
    const ctx = setup({
      'legal.html': `<p>Our host ${HOST_MARK}.</p>`,
      'privacy.html': `<p>Last update: ${DATE_MARK}</p>`,
      'support.html': '<p>Write to us.</p>',
    });
    const { status, out, calls } = run(ctx, args);
    assert.equal(status, 1);
    assert.match(out, /STOP: /);
    assert.ok(out.includes(`legal.html: ${HOST_MARK}`), out);
    assert.ok(out.includes(`privacy.html: ${DATE_MARK}`), out);
    assert.ok(!out.includes('support.html:'), out);
    assert.deepEqual(calls, [], 'npx ran: the script built or deployed');
  });
}

test('goes on to the build when no page holds a mark', () => {
  const ctx = setup({ 'legal.html': '<p>Our host Example Host, France.</p>' });
  const { out, calls } = run(ctx, ['--deploy']);
  assert.ok(!out.includes('before publication'), out);
  assert.match(calls[0] ?? '', /^npx expo export --platform web/);
  // The stand-in build fails, so nothing is deployed.
  assert.ok(!calls.some((call) => call.includes('firebase-tools')), calls.join('\n'));
});

/** The Content-Security-Policy that the script wrote for the deploy. */
const deployPolicy = (ctx) => JSON.parse(readFileSync(join(ctx.mobile, 'firebase.deploy.json'), 'utf8')).hosting.headers[0].headers[0].value;

const PAGES = { 'support.html': '<p>Write to us.</p>' };

test('reads the export form of the feedback address, as Expo does, and lets the website reach it', () => {
  const ctx = setup(PAGES, { '.env.local': ['export EXPO_PUBLIC_FEEDBACK_URL=https://feedback.example.com/v1'] });
  const { out, calls } = run(ctx);
  assert.ok(!out.includes('No feedback address'), out);
  assert.equal(deployPolicy(ctx), 'https://example-project.firebaseapp.com https://feedback.example.com');
  assert.match(calls[0] ?? '', /^npx expo export --platform web/);
});

test('stops before the build on an http feedback address in the export form', () => {
  const ctx = setup(PAGES, { '.env.local': ['export EXPO_PUBLIC_FEEDBACK_URL=http://127.0.0.1:8787/feedback'] });
  const { status, out, calls } = run(ctx);
  assert.equal(status, 1, out);
  assert.match(out, /STOP: EXPO_PUBLIC_FEEDBACK_URL must be an https address/);
  assert.deepEqual(calls, [], 'npx ran: the script built');
});

test('takes the feedback address of .env.local over the one of .env, as Expo does', () => {
  const ctx = setup(PAGES, {
    '.env': ['EXPO_PUBLIC_FEEDBACK_URL=https://other.example.com/v1'],
    '.env.local': ['EXPO_PUBLIC_FEEDBACK_URL=https://feedback.example.com/v1'],
  });
  run(ctx);
  assert.equal(deployPolicy(ctx), 'https://example-project.firebaseapp.com https://feedback.example.com');
});
