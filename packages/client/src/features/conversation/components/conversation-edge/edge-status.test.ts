import { describe, expect, it } from 'vitest';
import {
  conversationAnnouncement,
  conversationCaption,
  type EdgeCall,
} from './edge-status';

const call: EdgeCall = {
  status: 'connected',
  trouble: null,
  microphoneMuted: false,
};

describe('what the Composer caption shows during a Conversation', () => {
  it('shows Connecting… before the Conversation connects', () => {
    expect(conversationCaption({ ...call, status: 'connecting' }, '0:00')).toBe(
      'Connecting…',
    );
  });

  it.each([
    call,
    { ...call, microphoneMuted: true },
    { ...call, trouble: 'reconnecting' },
    { ...call, trouble: 'microphone-blocked' },
  ] satisfies EdgeCall[])('shows only time after connection in %j', (state) => {
    expect(conversationCaption(state, '3:14')).toBe('3:14');
  });
});

describe('Conversation announcements', () => {
  it('announces connecting and connected once each', () => {
    const connecting = { ...call, status: 'connecting' } as const;

    expect(conversationAnnouncement(null, connecting)).toBe('Connecting…');
    expect(conversationAnnouncement(connecting, call)).toBe('Connected');
    expect(conversationAnnouncement(call, { ...call })).toBe('');
  });

  it('announces microphone changes during a reconnect and recovery with the microphone muted', () => {
    const reconnecting = { ...call, trouble: 'reconnecting' } as const;

    const muted = { ...reconnecting, microphoneMuted: true };

    expect(conversationAnnouncement(call, reconnecting)).toBe('Reconnecting…');
    expect(conversationAnnouncement(reconnecting, muted)).toBe('Mic off');
    expect(conversationAnnouncement(muted, reconnecting)).toBe('Mic on');
    expect(conversationAnnouncement(muted, { ...muted, trouble: null })).toBe(
      'Reconnected',
    );
  });
});
