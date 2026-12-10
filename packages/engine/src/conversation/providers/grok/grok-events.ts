import { z } from 'zod';
import type { ConversationProviderEvent } from '../../provider';
import { grokErrorWhy } from './grok-reasons';

const responseStatus = z.object({ status: z.string().optional() });

// One JSON text frame from the realtime socket. Fields Argo does not read are dropped.
const grokFrame = z.object({
  type: z.string(),
  transcript: z.string().optional(),
  delta: z.string().optional(),
  item_id: z.string().optional(),
  response_id: z.string().optional(),
  name: z.string().optional(),
  call_id: z.string().optional(),
  arguments: z.string().optional(),
  response: responseStatus.optional(),
});

export type GrokFrame = z.infer<typeof grokFrame>;

export type GrokText =
  | { kind: 'frame'; frame: GrokFrame }
  | { kind: 'ignored' }
  | { kind: 'unreadable' };

const requestField = z.object({ request: z.string().optional() });

// JSON that is not a frame is ignored. JSON that does not parse is unreadable, and the text is not kept.
export function readGrokText(message: string): GrokText {
  try {
    const parsed = grokFrame.safeParse(JSON.parse(message));

    return parsed.success
      ? { kind: 'frame', frame: parsed.data }
      : { kind: 'ignored' };
  } catch {
    return { kind: 'unreadable' };
  }
}

const idOf = (message: GrokFrame, fallback: string): string =>
  message.item_id ?? message.response_id ?? fallback;

const requestOf = (argumentsText: string | undefined): string => {
  if (argumentsText === undefined) return '';

  try {
    const parsed = requestField.safeParse(JSON.parse(argumentsText));

    return parsed.success ? (parsed.data.request ?? '') : '';
  } catch {
    return '';
  }
};

const personUpdated = (message: GrokFrame): ConversationProviderEvent[] => {
  if (message.transcript === undefined) return [];

  return [
    {
      type: 'person.transcript',
      id: idOf(message, 'person'),
      text: message.transcript,
      final: false,
    },
  ];
};

const personCompleted = (message: GrokFrame): ConversationProviderEvent[] => {
  const text = (message.transcript ?? '').trim();

  if (!text) return [];

  const id = idOf(message, 'person');

  return [
    { type: 'person.transcript', id, text, final: true },
    { type: 'person.turn.completed', id, text },
  ];
};

const voiceDelta = (message: GrokFrame): ConversationProviderEvent[] => {
  if (message.delta === undefined) return [];

  return [
    {
      type: 'voice.transcript',
      id: idOf(message, 'voice'),
      text: message.delta,
      final: false,
    },
  ];
};

const voiceDone = (message: GrokFrame): ConversationProviderEvent[] => {
  const id = idOf(message, 'voice');

  return [
    {
      type: 'voice.transcript',
      id,
      text: message.transcript ?? '',
      final: true,
    },
    { type: 'voice.turn.completed', id },
  ];
};

const workOf = (message: GrokFrame): ConversationProviderEvent[] => {
  if (message.name !== 'ask_agent' || message.call_id === undefined) return [];

  const event = {
    type: 'work.requested' as const,
    requestId: message.call_id,
    text: requestOf(message.arguments),
  };

  if (message.item_id === undefined) return [event];

  return [{ ...event, turnId: message.item_id }];
};

const speakingStopped = (message: GrokFrame): ConversationProviderEvent[] => {
  if (message.response?.status !== 'cancelled')
    return [{ type: 'speaking', speaking: false }];

  return [{ type: 'speaking', speaking: false, interrupted: true }];
};

// Provider events for one JSON frame. Vendor text, including an error body, is never copied out.
export function eventsOf(message: GrokFrame): ConversationProviderEvent[] {
  switch (message.type) {
    case 'session.updated':
      return [{ type: 'status', status: 'connected' }];
    case 'input_audio_buffer.speech_started':
      return [{ type: 'person.speaking', speaking: true }];
    case 'input_audio_buffer.speech_stopped':
      return [{ type: 'person.speaking', speaking: false }];
    case 'conversation.item.input_audio_transcription.updated':
      return personUpdated(message);
    case 'conversation.item.input_audio_transcription.completed':
      return personCompleted(message);
    case 'response.output_audio_transcript.delta':
    case 'response.audio_transcript.delta':
      return voiceDelta(message);
    case 'response.output_audio_transcript.done':
    case 'response.audio_transcript.done':
      return voiceDone(message);
    case 'response.created':
      return [{ type: 'speaking', speaking: true }];
    case 'response.done':
      return speakingStopped(message);
    case 'response.function_call_arguments.done':
      return workOf(message);
    case 'error':
      return [{ type: 'closed', reason: 'error', why: grokErrorWhy }];
    default:
      return [];
  }
}
