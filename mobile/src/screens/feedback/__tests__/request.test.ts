import {
  buildFeedbackRequest,
  EMAIL_MAX_LENGTH,
  type FeedbackDraft,
  leavesYourPhone,
  MESSAGE_MAX_LENGTH,
} from '../request';

const REFERENCE = '0b6f3a52-6f0e-4c71-9a3e-1d2c3b4a5f60';
const CONTEXT = { appVersion: '2.0.0', platform: 'ios' as const };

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
    const items = leavesYourPhone(request);
    const listed = items.map((item) => item.key).filter((key) => key !== 'sign_in_proof');
    expect(listed).toEqual(bodyKeys(request.body));
    expect(listed).toEqual(request.fields.map((field) => field.key));
    // The sign-in proof leaves the phone too, in a header: the list names it once.
    expect(items.filter((item) => item.key === 'sign_in_proof')).toHaveLength(1);
    for (const item of items) expect(item.text.length).toBeGreaterThan(0);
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
    const items = leavesYourPhone(buildFeedbackRequest(draft({ email: 'sam@example.com' }), CONTEXT, REFERENCE));
    const text = items.map((item) => item.text).join('\n');
    expect(text).toContain('sam@example.com');
    expect(text).toContain('2.0.0');
  });

  it('has the limits of the contract', () => {
    expect(MESSAGE_MAX_LENGTH).toBe(4000);
    expect(EMAIL_MAX_LENGTH).toBe(254);
  });
});
