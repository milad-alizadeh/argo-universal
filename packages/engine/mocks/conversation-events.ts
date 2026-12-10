import {
  providerEvent,
  type ConversationEvent,
} from '../src/conversation/conversation-types';
import { detachedSessions } from '../src/conversation/session-link';

export const start: Extract<ConversationEvent, { type: 'call.start' }> = {
  type: 'call.start',
  conversationId: 'call-1',
  sessionId: 'session-1',
  offer: 'offer',
};

const replacement = new AbortController().signal;

export const events: ConversationEvent[] = [
  start,
  { type: 'call.answered', answer: 'answer', canLook: false },
  { type: 'call.end', reason: 'person' },
  { type: 'call.failed', message: 'no' },
  { type: 'call.sessionGone', reason: 'session-closed' },
  { type: 'call.sessionGone', reason: 'session-archived' },
  { type: 'call.appDisconnected' },
  { type: 'call.appReconnect', signal: replacement },
  { type: 'call.appReattached', signal: replacement },
  { type: 'voice.say', say: { kind: 'tell', text: 'Done', delivery: 'speak' } },
  providerEvent({ type: 'status', status: 'connected' }),
  providerEvent({ type: 'status', status: 'disconnected' }),
  providerEvent({ type: 'status', status: 'error' }),
  providerEvent({ type: 'closed', reason: 'ended' }),
  providerEvent({ type: 'closed', reason: 'limit' }),
  providerEvent({ type: 'limit', remaining: 0.1 }),
  providerEvent({ type: 'usage', inputTokens: 9, outputTokens: 1 }),
  providerEvent({
    type: 'usage',
    inputTokens: 900,
    outputTokens: 100,
    limit: { remaining: 0.05 },
  }),
  providerEvent({
    type: 'person.transcript',
    id: 'p1',
    text: 'Hello',
    final: true,
  }),
  { type: 'call.turns', running: false },
  { type: 'call.turns', running: true },
  providerEvent({ type: 'speaking', speaking: true }),
  providerEvent({ type: 'speaking', speaking: false }),
  providerEvent({ type: 'person.speaking', speaking: true }),
  providerEvent({ type: 'person.speaking', speaking: false }),
  providerEvent({ type: 'trouble', trouble: 'microphone-blocked' }),
  { type: 'session.turn', running: true },
  { type: 'session.turn', running: false },
  { type: 'sessions.attach', sessions: detachedSessions },
];
