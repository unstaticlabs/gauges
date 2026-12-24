// Tests for the check of the feedback address in `deploy-web.mjs`. Run with
// `node --test scripts/__tests__/` (`npm test` runs it after Jest).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bundleHasFeedbackUrl, feedbackOrigin } from '../feedback-origin.mjs';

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
