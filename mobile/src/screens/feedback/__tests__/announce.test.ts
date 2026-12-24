import { announceWith, nextLiveText, sendAnnouncement, supportCodeAnnouncement } from '../announce';

describe('what screen readers hear', () => {
  it('after a send: the text of the error, and nothing for "Sent" (the focus goes to its title)', () => {
    expect(sendAnnouncement('sending', 'failed')).toBe(
      'Could not send. Try again. If the first try reached us, we still get your message only once.',
    );
    expect(sendAnnouncement('sending', 'offline')).toBe(
      'Could not reach Gauges. Your message stays here. Check your connection, then try again.',
    );
    expect(sendAnnouncement('sending', 'rateLimited')).toBe(
      'Too many messages for now. Your message stays here. Try again in an hour. If it still does not go, try again tomorrow.',
    );
    expect(sendAnnouncement('sending', 'sent')).toBeNull();
  });

  it('only when a send ends, never when the form opens or the user types', () => {
    expect(sendAnnouncement('editing', 'editing')).toBeNull();
    expect(sendAnnouncement('failed', 'editing')).toBeNull();
    expect(sendAnnouncement('editing', 'sending')).toBeNull();
    expect(sendAnnouncement('failed', 'failed')).toBeNull();
  });

  it('after "Remove the support code" and "Add the support code back": the new line', () => {
    expect(supportCodeAnnouncement(false)).toBe('No support code: your user ID is not written on your message.');
    expect(supportCodeAnnouncement(true)).toBe(
      'Support code: your user ID is written on your message, so that we can find your account if you ask us for help.',
    );
  });

  it('the same text twice in a row still changes the live region, so it is heard again', () => {
    const first = nextLiveText('', 'Could not send.');
    expect(first).toBe('Could not send.');
    const second = nextLiveText(first, 'Could not send.');
    expect(second).not.toBe(first);
    expect(second.trim()).toBe('Could not send.');
    expect(nextLiveText(second, 'Could not send.')).toBe(first);
  });

  it('iOS and Android announce; the web uses a live region that exists from the start', () => {
    expect(announceWith('ios')).toBe('announce');
    expect(announceWith('android')).toBe('announce');
    expect(announceWith('web')).toBe('liveRegion');
  });
});
