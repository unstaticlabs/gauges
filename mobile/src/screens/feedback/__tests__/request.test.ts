import type { ProofContents } from '../proof';
import {
  buildFeedbackRequest,
  EMAIL_MAX_LENGTH,
  type FeedbackDraft,
  hasSameContent,
  isEmailValid,
  isSendable,
  leavesYourPhone,
  MESSAGE_MAX_LENGTH,
} from '../request';

const REFERENCE = '0b6f3a52-6f0e-4c71-9a3e-1d2c3b4a5f60';
const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };
const PROOF: ProofContents = {
  source: 'token',
  logins: ['google'],
  emails: ['sam@example.com'],
  unknownEmail: false,
  name: true,
  picture: false,
  accounts: ['google'],
};

const draft = (patch: Partial<FeedbackDraft> = {}): FeedbackDraft => ({
  kind: 'problem',
  message: 'The gauge of the plants did not turn red.',
  email: '',
  includeSupportCode: true,
  ...patch,
});

/** The keys of the JSON body, in order. */
const bodyKeys = (body: string) => Object.keys(JSON.parse(body) as object);

describe('the request and "What leaves your phone" come from one object (AC1)', () => {
  const cases: [string, FeedbackDraft][] = [
    ['with the support code, no email', draft()],
    ['without the support code', draft({ includeSupportCode: false })],
    ['with an email', draft({ email: 'sam@example.com' })],
    ['an idea, with an email and no support code', draft({ kind: 'idea', email: 'sam@example.com', includeSupportCode: false })],
  ];

  it.each(cases)('%s: each field of the body is in the list, and nothing else', (_name, value) => {
    const request = buildFeedbackRequest(value, CONTEXT, REFERENCE);
    const items = leavesYourPhone(request, PROOF);
    const listed = items.flatMap((item) => item.fields);
    expect([...listed].sort()).toEqual(bodyKeys(request.body).sort());
    expect(new Set(listed).size).toBe(listed.length);
    // The sign-in proof leaves the phone too, in a header: the list names it once.
    expect(items.filter((item) => item.key === 'sign_in_proof')).toHaveLength(1);
    for (const item of items) expect(item.text.length).toBeGreaterThan(0);
  });

  it('says when the support code is removed, and names no field for it', () => {
    const kept = leavesYourPhone(buildFeedbackRequest(draft(), CONTEXT, REFERENCE), PROOF);
    const removed = leavesYourPhone(buildFeedbackRequest(draft({ includeSupportCode: false }), CONTEXT, REFERENCE), PROOF);
    const line = (items: typeof kept) => items.find((item) => item.key === 'support_code')!;
    expect(line(kept).text).toMatch(/^Support code:/);
    expect(line(removed).text).toMatch(/^No support code:/);
    expect(line(removed).fields).toEqual([]);
    // The line of the proof does not change with the support code.
    const proof = (items: typeof kept) => items.find((item) => item.key === 'sign_in_proof')!.text;
    expect(proof(removed)).toBe(proof(kept));
  });

  it('the body holds the values of the fields', () => {
    const request = buildFeedbackRequest(draft({ email: ' sam@example.com ' }), CONTEXT, REFERENCE);
    expect(JSON.parse(request.body)).toEqual({
      reference: REFERENCE,
      kind: 'problem',
      message: 'The gauge of the plants did not turn red.',
      app_version: '2.0.0',
      platform: 'ios',
      email: 'sam@example.com',
      include_account_id: true,
    });
  });

  it('leaves out the email when it is empty, and the support code when the user removes it', () => {
    const request = buildFeedbackRequest(draft({ email: '   ', includeSupportCode: false }), CONTEXT, REFERENCE);
    expect(bodyKeys(request.body)).toEqual(['reference', 'kind', 'message', 'app_version', 'platform']);
  });

  it('never sends the error text in this version', () => {
    const request = buildFeedbackRequest(draft(), CONTEXT, REFERENCE);
    expect(bodyKeys(request.body)).not.toContain('error_text');
  });

  it('keeps the message as the user typed it', () => {
    const message = '  Two lines\nand spaces  ';
    const request = buildFeedbackRequest(draft({ message }), CONTEXT, REFERENCE);
    expect((JSON.parse(request.body) as { message: string }).message).toBe(message);
  });

  it('names the email and the version in the list', () => {
    const items = leavesYourPhone(buildFeedbackRequest(draft({ email: 'sam@example.com' }), CONTEXT, REFERENCE), PROOF);
    const text = items.map((item) => item.text).join('\n');
    expect(text).toContain('Your email: sam@example.com');
    expect(text).toContain('Gauges 2.0.0 on iOS');
  });

  it('has the limits of the contract', () => {
    expect(MESSAGE_MAX_LENGTH).toBe(4000);
    expect(EMAIL_MAX_LENGTH).toBe(254);
  });
});

describe('the email', () => {
  it.each(['', '  ', 'sam@example.com', ' sam.demo+gauges@example.co.uk '])('accepts %p', (email) => {
    expect(isEmailValid(email)).toBe(true);
  });

  it.each(['sam', 'sam@', 'sam@example', 'sam @example.com', `${'a'.repeat(250)}@b.cd`])('refuses %p', (email) => {
    expect(isEmailValid(email)).toBe(false);
    expect(isSendable(draft({ email }))).toBe(false);
  });
});

describe('"same content" for a kept request with an image', () => {
  const SHOT = { image: { uri: 'file:///demo-cache/ImagePicker/1F2E3D4C-demo.jpg', width: 1170, height: 2532 }, marks: [] };
  const withImage = buildFeedbackRequest(draft(), CONTEXT, REFERENCE, { base64: 'AAAA', source: SHOT });

  it('the same text and the same screenshot: the same content', () => {
    expect(hasSameContent(draft(), withImage, SHOT)).toBe(true);
    expect(hasSameContent(draft({ message: 'Another text.' }), withImage, SHOT)).toBe(false);
  });

  it('an image with no screenshot to say where it comes from is never the same content, even with the same text', () => {
    const { screenshot: _source, ...withoutSource } = withImage;
    expect(withoutSource.fields.some((field) => field.key === 'image_jpeg_base64')).toBe(true);
    expect(hasSameContent(draft(), withoutSource, null)).toBe(false);
  });
});
