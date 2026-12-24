// Tests for the static pages of the website. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findComments, isStaticPage } from '../static-pages.mjs';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="gauges-static-page" content="legal">
<style>
  /* A CSS comment is not an HTML comment. */
  body { margin: 0; }
</style>
<script>var marker = "<!-- not a comment -->";</script>
</head>
<body>
  <p>Text</p>
</body>
</html>
`;

test('finds the static pages by their meta tag', () => {
  assert.ok(isStaticPage(page));
  assert.ok(!isStaticPage('<!doctype html><html><body><!--$--><div id="root"></div><!--/$--></body></html>'));
});

test('finds HTML comments, but not the text of a script or a style', () => {
  assert.deepEqual(findComments(page), []);
  const withNote = page.replace('<p>Text</p>', '<p>Text <!-- a note --></p>\n<!--\n  more\n-->');
  assert.deepEqual(findComments(withNote), ['<!-- a note -->', '<!--\n  more\n-->']);
});

test('each page in public/ is a static page with no HTML comment', () => {
  const pages = readdirSync(publicDir).filter((name) => name.endsWith('.html'));
  assert.ok(pages.length >= 5);
  for (const name of pages) {
    const text = readFileSync(join(publicDir, name), 'utf8');
    assert.ok(isStaticPage(text), `${name} has no gauges-static-page meta tag`);
    assert.deepEqual(findComments(text), [], `${name} has an HTML comment`);
  }
});

/** The text of a page between `start` and the next `end`, with no tags. */
function part(name, start, end) {
  const text = readFileSync(join(publicDir, name), 'utf8');
  const from = text.indexOf(start);
  assert.ok(from >= 0, `${name} has no "${start}"`);
  const to = text.indexOf(end, from + start.length);
  return text.slice(from, to < 0 ? undefined : to).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
}

const HOST = '[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION]';

test('the pages say where feedback goes, what stays, and keep the mark of the host', () => {
  // The service of feedback gets technical data too, not only Google.
  const technical = part('privacy.html', '<td>Technical data</td>', '</tr>');
  assert.match(technical, /feedback/);
  assert.ok(technical.includes(HOST), 'the "Technical data" row has no mark of the host');

  // Transfers: the host of the feedback tool and the providers of the AI models.
  const transfers = part('privacy.html', '<h2>Transfers outside the European Union</h2>', '<h2>');
  assert.ok(transfers.includes(HOST), 'the transfers have no mark of the host');
  assert.match(transfers, /AI model/);

  // "In short" no longer says that the app deletes all data.
  const short = part('privacy.html', '<strong>In short:</strong>', '</p>');
  assert.match(short, /feedback/i);

  // Delete your account: sent feedback stays.
  const stays = part('delete-account.html', '<h2>What stays</h2>', '</ul>');
  assert.match(stays, /feedback that you sent/);

  // Legal notice: the host of the feedback tool, with the mark.
  const host = part('legal.html', '<h2>Host</h2>', '</ul>');
  assert.ok(host.includes(HOST), 'the "Host" section has no mark of the host');
});
