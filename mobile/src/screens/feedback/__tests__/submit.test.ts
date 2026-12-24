/**
 * @jest-environment ./src/screens/feedback/__testSupport__/nodeFetchEnvironment.js
 *
 * The code between the Send button and the request, against the example
 * feedback service, with real HTTP.
 */
import { type FeedbackServer, startFeedbackServer } from '../../../../scripts/feedback-server';
import { editDraft, type FormState, openForm } from '../draft';
import { createSubmitter, type SubmitOptions } from '../submit';

declare const nodeFetch: typeof fetch;

const PROOF = 'demo-sign-in-proof';
const CONTEXT = { appVersion: '2.0.0', platform: 'web' as const };
const uuid = () => crypto.randomUUID();

let server: FeedbackServer;
beforeEach(async () => {
  server = await startFeedbackServer();
});
afterEach(async () => {
  await server.close();
});

const filled = (): FormState => editDraft(openForm(uuid), { message: 'The reminder came at the wrong time.' }, uuid);

function options(patch: Partial<SubmitOptions> = {}): SubmitOptions {
  return {
    url: server.url,
    context: CONTEXT,
    getProof: async () => PROOF,
    fetch: nodeFetch,
    newReference: uuid,
    ...patch,
  };
}

describe('a tap on Send', () => {
  it('shows "Sending…" first, sends one request, then shows the result', async () => {
    const shown: FormState[] = [];
    const finish = await createSubmitter().submit(filled(), options(), (started) => shown.push(started));
    expect(shown.map((state) => state.status)).toEqual(['sending']);
    expect(server.received).toHaveLength(1);
    expect(finish).not.toBeNull();
    const after = finish!(shown[0]);
    expect(after.status).toBe('sent');
    expect(after.sentReference).toBe(JSON.parse(server.received[0].body).reference);
  });

  it('a second tap while the first runs sends nothing', async () => {
    const submitter = createSubmitter();
    const form = filled();
    const [first, second] = await Promise.all([
      submitter.submit(form, options(), () => undefined),
      submitter.submit(form, options(), () => undefined),
    ]);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(server.received).toHaveLength(1);
  });

  it('takes a new tap after the first one ended', async () => {
    const submitter = createSubmitter();
    server.setMode('unavailable');
    const failed = (await submitter.submit(filled(), options(), () => undefined))!;
    expect(failed).not.toBeNull();
    server.setMode('created');
    expect(await submitter.submit(filled(), options(), () => undefined)).not.toBeNull();
    expect(server.received).toHaveLength(2);
  });

  it('with no message, it does nothing', async () => {
    const shown: FormState[] = [];
    expect(await createSubmitter().submit(openForm(uuid), options(), (started) => shown.push(started))).toBeNull();
    expect(shown).toEqual([]);
    expect(server.received).toHaveLength(0);
  });

  it('hands the proof to the form before the request leaves', async () => {
    const seen: number[] = [];
    await createSubmitter().submit(filled(), options({ onProof: () => seen.push(server.received.length) }), () => undefined);
    expect(seen).toEqual([0]);
  });

  it('no network to read the proof: "Could not reach Gauges", the draft stays, nothing leaves', async () => {
    const form = filled();
    const getProof = () => Promise.reject(Object.assign(new Error('network'), { code: 'unavailable' }));
    let started: FormState | null = null;
    const finish = await createSubmitter().submit(form, options({ getProof }), (state) => (started = state));
    const after = finish!(started!);
    expect(after.status).toBe('offline');
    expect(after.draft).toEqual(form.draft);
    expect(server.received).toHaveLength(0);
  });
});
