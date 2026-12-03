import type { Conversation } from '@repo/contracts';

export type EdgeCall = Pick<Conversation, 'status' | 'trouble'> & {
  microphoneMuted: boolean;
};

const connecting = 'Connecting…';

export function conversationCaption(call: EdgeCall, elapsed: string): string {
  return call.status === 'connecting' ? connecting : elapsed;
}

export function conversationCaptionTone(call: EdgeCall): 'neutral' | 'danger' {
  return call.status === 'connected' &&
    (call.trouble === 'microphone-blocked' || call.microphoneMuted)
    ? 'danger'
    : 'neutral';
}

const troubleMessages = {
  reconnecting: 'Reconnecting…',
  'microphone-blocked': 'Mic blocked',
} as const;

const recoveryMessages = {
  reconnecting: 'Reconnected',
  'microphone-blocked': 'Mic available',
} as const;

export function conversationAnnouncement(
  previous: EdgeCall | null,
  next: EdgeCall,
): string {
  const messages: string[] = [];

  if (next.status !== previous?.status) {
    messages.push(next.status === 'connecting' ? connecting : 'Connected');
  }

  if (next.trouble && next.trouble !== previous?.trouble) {
    messages.push(troubleMessages[next.trouble]);
  } else if (!next.trouble && previous?.trouble) {
    messages.push(recoveryMessages[previous.trouble]);
  }

  if (next.microphoneMuted !== (previous?.microphoneMuted ?? false)) {
    messages.push(next.microphoneMuted ? 'Mic off' : 'Mic on');
  }

  return messages.join('. ');
}
