// Tests for the static pages of the website. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { findComments, findPlaceholders, isStaticPage } from '../static-pages.mjs';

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

test('finds the marks of facts to give before publication', () => {
  const marked = page.replace(
    '<p>Text</p>',
    '<p>Our host [HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION].</p>\n<p>Last update: [DATE OF PUBLICATION: TO BE SET WHEN PUBLISHED]</p>',
  );
  assert.deepEqual(findPlaceholders(marked), [
    '[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION]',
    '[DATE OF PUBLICATION: TO BE SET WHEN PUBLISHED]',
  ]);
  assert.deepEqual(findPlaceholders(page), []);
  assert.deepEqual(findPlaceholders('<p>See [1] and [the list: below].</p>'), []);
});

test('finds a mark that a line break cuts, and gives it on one line', () => {
  const cut = page.replace(
    '<p>Text</p>',
    '<p>Our host [HOST NAME AND\n  COUNTRY: TO BE GIVEN BEFORE\n  PUBLICATION].</p>\n<p>Last update: [DATE OF PUBLICATION: TO\r\nBE SET WHEN PUBLISHED]</p>',
  );
  assert.deepEqual(findPlaceholders(cut), [
    '[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE PUBLICATION]',
    '[DATE OF PUBLICATION: TO BE SET WHEN PUBLISHED]',
  ]);
  // A mark starts at the last "[" that is still open before it.
  assert.deepEqual(findPlaceholders('<p>See [1] or [a\nlist [HOST: TO BE\nGIVEN]</p>'), ['[HOST: TO BE GIVEN]']);
  assert.deepEqual(findPlaceholders('<p>[the list:\nbelow] and [notes:\nto be read]</p>'), []);
});

test('finds a mark that holds brackets, cut by a line break or not', () => {
  const date = '[DATE: TO BE SET [YYYY-MM-DD]]';
  assert.deepEqual(findPlaceholders(date), [date]);
  assert.deepEqual(findPlaceholders('<p>Last update: [DATE: TO BE\n  SET [YYYY-MM-DD]].</p>'), [date]);
  assert.deepEqual(findPlaceholders('<p>Last update: [DATE: TO BE SET\r\n[YYYY-MM-DD]]</p>'), [date]);
  assert.deepEqual(findPlaceholders('<p>[DATE [YYYY-MM-DD]: TO\nBE SET]</p>'), ['[DATE [YYYY-MM-DD]: TO BE SET]']);
  // A mark that is never closed goes to the end of the text: the stop
  // quotes too much, but the mark does not go online.
  assert.deepEqual(findPlaceholders('<p>[DATE: TO BE SET [YYYY-MM-DD]</p>\n<p>[1]</p>'), [
    '[DATE: TO BE SET [YYYY-MM-DD]</p> <p>[1]</p>',
  ]);
});

test('finds each mark of the pages in public/', () => {
  // Each ": TO BE" in upper case starts the rest of a mark. The count stays
  // right once the facts replace the marks: then both are 0.
  for (const name of readdirSync(publicDir).filter((n) => n.endsWith('.html'))) {
    const text = readFileSync(join(publicDir, name), 'utf8');
    const found = findPlaceholders(text);
    assert.equal(found.length, (text.match(/:\s*TO\s+BE\s/g) ?? []).length, `${name}: ${found.join(' | ')}`);
    for (const mark of found) assert.match(mark, /^\[[^[\]]*: TO BE [^[\]]*\]$/, `${name}: ${mark}`);
  }
});

// These checks read the sentences, so they pass with a mark or with the
// real fact. `scripts/deploy-web.mjs` refuses to publish a page with a mark.
test('the pages say where feedback goes, who reads it, and what stays', () => {
  // The service of feedback gets technical data too, not only Google.
  const technical = part('privacy.html', '<td>Technical data</td>', '</tr>');
  assert.match(technical, /When you send feedback, the service that receives it, at our host \S.*?, also receives your IP address/);

  // Who receives your data: the host of the feedback tool, the people who sort
  // it, the AI agents, and the providers of their models. An agent reads all
  // the feedback, the email address and the account ID too when they were
  // sent, so the provider gets "your feedback", not only "your message".
  // It also opens the screenshot, which goes to the provider too.
  const receives = part('privacy.html', '<h2>Who receives your data</h2>', '<h2>');
  assert.match(receives, /goes to the tool where we sort feedback, at our host \S/);
  assert.match(
    receives,
    /When an AI agent reads your feedback or opens its screenshot, the feedback and the screenshot go to the provider of its AI model/,
  );

  // Transfers: the host of the feedback tool and the providers of the AI models.
  const transfers = part('privacy.html', '<h2>Transfers outside the European Union</h2>', '<h2>');
  assert.match(transfers, /Your feedback goes to our host \S/);
  assert.match(
    transfers,
    /When an AI agent reads your feedback or opens its screenshot, the feedback and the screenshot go to the provider of its AI model \S/,
  );
  assert.match(transfers, /the transfer relies on \S/);

  for (const [name, text] of [
    ['Who receives your data', receives],
    ['Transfers', transfers],
  ]) {
    assert.doesNotMatch(text, /your message goes to/, `"${name}" says "your message" for what the AI provider gets`);
  }

  // A screenshot: what leaves with it, and what does not.
  const feedback = part('privacy.html', '<td>Your feedback</td>', '</tr>');
  assert.match(feedback, /If you add a screenshot, the app sends it too, as the preview in the form shows it, with the marks that you drew\./);
  assert.match(feedback, /What you hide with a mask is removed on your device before the image leaves it\./);
  assert.match(feedback, /The image does not contain the date, the place, or the device model of the original\./);
  const page = part('privacy.html', '<h1>', '</body>');
  assert.doesNotMatch(page, /does not read your contacts, your location, or your photos/);
  assert.doesNotMatch(page, /does not record, keep, or send images/);
  assert.match(page, /It does not read your photos, except the one image that you pick to add to your feedback\./);
  assert.match(page, /We keep your feedback, with its screenshot, as long as its record exists/);
  const device = part('privacy.html', '<h2>Data on your device</h2>', '</ul>');
  assert.match(device, /while a screenshot is in the feedback form, a copy of the image that you picked/);

  // "In short" no longer says that the app deletes all data.
  const short = part('privacy.html', '<strong>In short:</strong>', '</p>');
  assert.match(short, /feedback/i);

  // Delete your account: sent feedback stays.
  const stays = part('delete-account.html', '<h2>What stays</h2>', '</ul>');
  assert.match(stays, /feedback that you sent/);

  // Legal notice: the host of the feedback tool.
  const host = part('legal.html', '<h2>Host</h2>', '</ul>');
  assert.match(host, /Feedback that you send from the app: our host \S/);
});
