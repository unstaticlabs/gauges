import { canSend, editDraft, finishSending, type FormState, openForm, startSending } from '../draft';
import { MESSAGE_MAX_LENGTH } from '../request';
import type { SendOutcome } from '../send';

const CONTEXT = { appVersion: '2.0.0', platform: 'android' as const };

/** Gives the references ref-1, ref-2, … in order. */
function references() {
  let n = 0;
  return () => `ref-${++n}`;
}

function filledForm(next = references()): FormState {
  return editDraft(openForm(next), { message: 'The reminder came at the wrong time.' }, next);
}

describe('the reference (AC2)', () => {
  it('is made when the form opens', () => {
    expect(openForm(references()).reference).toBe('ref-1');
  });

  it('stays the same for "Try again", with the same bytes', () => {
    const next = references();
    const sending = startSending(filledForm(next), CONTEXT);
    const failed = finishSending(sending, 'failed', next);
    const again = startSending(failed, CONTEXT);
    expect(again.prepared).toBe(sending.prepared);
    expect(again.prepared?.reference).toBe(sending.prepared?.reference);
    expect(again.prepared?.body).toBe(sending.prepared?.body);
  });

  it('changes when the content changes after a failed send', () => {
    const next = references();
    const failed = finishSending(startSending(filledForm(next), CONTEXT), 'offline', next);
    const before = failed.prepared!.reference;
    const edited = editDraft(failed, { message: 'The reminder came one hour late.' }, next);
    expect(edited.reference).not.toBe(before);
    expect(edited.prepared).toBeNull();
    const resent = startSending(edited, CONTEXT);
    expect(resent.prepared?.reference).toBe(edited.reference);
    expect(JSON.parse(resent.prepared!.body).reference).toBe(edited.reference);
  });

  it.each([
    ['the kind', { kind: 'idea' as const }],
    ['the email', { email: 'sam@example.com' }],
    ['the support code', { includeSupportCode: false }],
  ])('changes when %s changes', (_name, patch) => {
    const next = references();
    const form = filledForm(next);
    expect(editDraft(form, patch, next).reference).not.toBe(form.reference);
  });

  it('comes back, with the same bytes, when an edit after a failed send is undone', () => {
    const next = references();
    const sending = startSending(filledForm(next), CONTEXT);
    const failed = finishSending(sending, 'offline', next);
    const edited = editDraft(failed, { message: `${failed.draft.message}!` }, next);
    expect(edited.reference).not.toBe(sending.prepared!.reference);
    const undone = editDraft(edited, { message: failed.draft.message }, next);
    expect(undone.reference).toBe(sending.prepared!.reference);
    expect(undone.prepared).toBe(sending.prepared);
    expect(startSending(undone, CONTEXT).prepared).toBe(sending.prepared);
  });

  it('comes back for each content that was sent without "Sent", also after another one', () => {
    const next = references();
    const a = finishSending(startSending(filledForm(next), CONTEXT), 'failed', next);
    const b = finishSending(startSending(editDraft(a, { kind: 'idea' }, next), CONTEXT), 'failed', next);
    expect(b.prepared!.reference).not.toBe(a.prepared!.reference);
    const backToA = editDraft(b, { kind: 'problem' }, next);
    expect(backToA.prepared).toBe(a.prepared);
    expect(editDraft(backToA, { kind: 'idea' }, next).prepared).toBe(b.prepared);
  });

  it('comes back when the content is the same but the email has spaces around it', () => {
    const next = references();
    const form = editDraft(filledForm(next), { email: 'sam@example.com' }, next);
    const failed = finishSending(startSending(form, CONTEXT), 'failed', next);
    expect(editDraft(failed, { email: ' sam@example.com ' }, next).prepared).toBe(failed.prepared);
  });

  it('does not come back for a content that reached "Sent"', () => {
    const next = references();
    const form = filledForm(next);
    const sent = finishSending(startSending(form, CONTEXT), 'sent', next);
    const again = editDraft(sent, { message: form.draft.message }, next);
    expect(again.prepared).toBeNull();
    expect(again.reference).not.toBe(sent.sentReference);
  });

  it('stays when an edit changes nothing', () => {
    const next = references();
    const form = filledForm(next);
    expect(editDraft(form, { message: form.draft.message }, next)).toBe(form);
  });

  it('is new after a sent message', () => {
    const next = references();
    const sending = startSending(filledForm(next), CONTEXT);
    const sent = finishSending(sending, 'sent', next);
    expect(sent.sentReference).toBe(sending.prepared?.reference);
    expect(sent.reference).not.toBe(sending.prepared?.reference);
    expect(sent.prepared).toBeNull();
  });
});

describe('each answer leads to its state, and the draft stays (AC4)', () => {
  it.each<[SendOutcome, FormState['status']]>([
    ['rateLimited', 'rateLimited'],
    ['failed', 'failed'],
    ['offline', 'offline'],
  ])('%s keeps the draft and the prepared request', (outcome, status) => {
    const next = references();
    const form = editDraft(filledForm(next), { email: 'sam@example.com' }, next);
    const sending = startSending(form, CONTEXT);
    const after = finishSending(sending, outcome, next);
    expect(after.status).toBe(status);
    expect(after.draft).toEqual(form.draft);
    expect(after.prepared).toBe(sending.prepared);
    expect(after.sentReference).toBeNull();
  });

  it('shows "Sent" only after a sent outcome', () => {
    const next = references();
    const sending = startSending(filledForm(next), CONTEXT);
    expect(sending.status).toBe('sending');
    for (const outcome of ['rateLimited', 'failed', 'offline'] as const) {
      expect(finishSending(sending, outcome, next).status).not.toBe('sent');
    }
    expect(finishSending(sending, 'sent', next).status).toBe('sent');
  });

  it('an edit after an error goes back to the form, with the text of the user', () => {
    const next = references();
    const failed = finishSending(startSending(filledForm(next), CONTEXT), 'failed', next);
    const edited = editDraft(failed, { message: `${failed.draft.message} Again.` }, next);
    expect(edited.status).toBe('editing');
    expect(edited.draft.message).toBe('The reminder came at the wrong time. Again.');
  });
});

describe('Send: one request for each tap', () => {
  it('is off with an empty message, or a message of spaces', () => {
    const next = references();
    expect(canSend(openForm(next))).toBe(false);
    expect(canSend(editDraft(openForm(next), { message: '   \n ' }, next))).toBe(false);
    expect(canSend(filledForm(next))).toBe(true);
  });

  it('is off with a message or an email that is too long', () => {
    const next = references();
    expect(canSend(editDraft(openForm(next), { message: 'a'.repeat(MESSAGE_MAX_LENGTH) }, next))).toBe(true);
    expect(canSend(editDraft(openForm(next), { message: 'a'.repeat(MESSAGE_MAX_LENGTH + 1) }, next))).toBe(false);
    expect(canSend(editDraft(filledForm(next), { email: `${'a'.repeat(250)}@b.cd` }, next))).toBe(false);
  });

  it('is off while a send runs, and the form refuses a second send and edits', () => {
    const next = references();
    const sending = startSending(filledForm(next), CONTEXT);
    expect(canSend(sending)).toBe(false);
    expect(startSending(sending, CONTEXT)).toBe(sending);
    expect(editDraft(sending, { message: 'Other text' }, next)).toBe(sending);
  });

  it('a result that comes after the form changed does nothing', () => {
    const next = references();
    const form = filledForm(next);
    expect(finishSending(form, 'sent', next)).toBe(form);
  });
});
