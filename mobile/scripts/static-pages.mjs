/**
 * Helpers for the static pages of the website: the pages in `public/`.
 *
 * A static page has the tag `<meta name="gauges-static-page" ...>`. The
 * HTML that Expo makes for the app does not have it. Its comments are React
 * markers (`<!--$-->`) that the app needs.
 *
 * The static pages are published as they are, so they must have no HTML
 * comments, and no mark of a fact still to give. `scripts/deploy-web.mjs`
 * and the tests check it.
 */

/** The text of a `<script>` or `<style>` element is not HTML: skip it. */
const RAW_TEXT = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENT = /<!--[\s\S]*?-->/g;

/** True if the HTML text is a static page from `public/`. */
export function isStaticPage(text) {
  return /<meta name="gauges-static-page" content="[^"]*">/.test(text);
}

/** The HTML comments of the text, outside `<script>` and `<style>` elements. */
export function findComments(text) {
  return text.replace(RAW_TEXT, '').match(COMMENT) ?? [];
}

/**
 * A visible mark that holds the place of a fact to give before the pages go
 * online, for example `[HOST NAME AND COUNTRY: TO BE GIVEN BEFORE
 * PUBLICATION]` or `[DATE: TO BE SET [YYYY-MM-DD]]`. Its text ": TO BE ", in
 * upper case, is found first. A line break or other spaces can cut it, also
 * between "TO" and "BE".
 */
const MARK_TEXT = /:\s*TO\s+BE\s/g;

/**
 * The marks of the text that are still to fill in before publication. Each
 * mark is given on one line, with single spaces.
 *
 * A mark starts at the last "[" before ": TO BE " that is still open, and
 * ends at the "]" that closes it, so it can hold brackets. A mark that is
 * never closed goes to the end of the text: a stop that quotes too much is
 * better than a mark that goes online.
 */
export function findPlaceholders(text) {
  const marks = [];
  let end = 0;
  for (const { index } of text.matchAll(MARK_TEXT)) {
    if (index < end) continue; // in the mark found before
    const start = openBracketBefore(text, index);
    if (start < 0) continue;
    end = closeBracketAfter(text, index);
    marks.push(text.slice(start, end).replace(/\s+/g, ' '));
  }
  return marks;
}

/** The index of the last "[" before `index` that is still open, or -1. */
function openBracketBefore(text, index) {
  let closed = 0;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (text[i] === ']') closed += 1;
    else if (text[i] === '[') {
      if (closed === 0) return i;
      closed -= 1;
    }
  }
  return -1;
}

/** The index after the "]" that closes the bracket open at `index`, or the end of the text. */
function closeBracketAfter(text, index) {
  let open = 0;
  for (let i = index; i < text.length; i += 1) {
    if (text[i] === '[') open += 1;
    else if (text[i] === ']') {
      if (open === 0) return i + 1;
      open -= 1;
    }
  }
  return text.length;
}
