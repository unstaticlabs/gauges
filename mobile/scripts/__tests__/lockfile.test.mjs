// Tests for the lock files of the app and of the backend. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
//
// The lock files must not hold a version of `@grpc/grpc-js` with a known
// advisory (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4). The fixed versions
// are 1.13.7 and later on the 1.13 line, and 1.14.6 and later. See
// "Firebase override" in `mobile/README.md`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const mobileDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lockFiles = {
  mobile: join(mobileDir, 'package-lock.json'),
  backend: join(mobileDir, '..', 'backend', 'package-lock.json'),
};

const PACKAGE = '@grpc/grpc-js';

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new Error(`not a version: ${version}`);
  return match.slice(1, 4).map(Number);
}

function compare(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

// True for the versions with a known advisory: below 1.13.7, and from
// 1.14.0 to 1.14.5.
export function isVulnerableGrpc(version) {
  const v = parseVersion(version);
  if (compare(v, [1, 13, 7]) < 0) return true;
  return compare(v, [1, 14, 0]) >= 0 && compare(v, [1, 14, 5]) <= 0;
}

// Each copy of the package in a lock file, as { path, version }.
function findCopies(lock, name) {
  return Object.entries(lock.packages ?? {})
    .filter(([path]) => path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`))
    .map(([path, entry]) => ({ path, version: entry.version }));
}

test('tells the versions of @grpc/grpc-js with an advisory', () => {
  for (const version of ['1.9.16', '1.10.0', '1.13.6', '1.14.0', '1.14.5']) {
    assert.ok(isVulnerableGrpc(version), `${version} should have an advisory`);
  }
  for (const version of ['1.13.7', '1.13.9', '1.14.6', '1.14.7', '1.15.0', '2.0.0']) {
    assert.ok(!isVulnerableGrpc(version), `${version} should have no advisory`);
  }
});

for (const [folder, file] of Object.entries(lockFiles)) {
  test(`${folder}/package-lock.json has no @grpc/grpc-js with an advisory`, () => {
    const lock = JSON.parse(readFileSync(file, 'utf8'));
    const copies = findCopies(lock, PACKAGE);
    assert.ok(copies.length > 0, `${folder}/package-lock.json has no ${PACKAGE}`);
    const bad = copies.filter(({ version }) => isVulnerableGrpc(version));
    assert.deepEqual(bad, [], `${folder}/package-lock.json has ${PACKAGE} with an advisory`);
  });
}
