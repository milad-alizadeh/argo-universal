import type { VoiceLanguage } from '@repo/contracts';
import { grokLanguageHint } from './grok-voices';

const askAgent = {
  type: 'function',
  name: 'ask_agent',
  description:
    "Hand the person's request for work to the Session's Agent, in their words.",
  parameters: {
    type: 'object',
    properties: {
      request: {
        type: 'string',
        description: "The person's request, in their words.",
      },
    },
    required: ['request'],
  },
} as const;

const opus = { type: 'audio/opus' } as const;

export type GrokSessionUpdate = {
  type: 'session.update';
  session: {
    voice: string;
    instructions: string;
    turn_detection: { type: 'server_vad' };
    tools: readonly (typeof askAgent)[];
    audio: {
      input: {
        format: typeof opus;
        transport: 'binary';
        transcription: {
          model: 'grok-transcribe';
          language_hint?: string;
        };
      };
      output: {
        format: typeof opus;
        transport: 'binary';
      };
    };
  };
};

// The one session.update a Grok voice call sends. One function. No search, no MCP, no file search.
export function sessionUpdateOf(input: {
  instructions: string;
  voice: string;
  language: VoiceLanguage;
}): GrokSessionUpdate {
  const transcription: GrokSessionUpdate['session']['audio']['input']['transcription'] =
    { model: 'grok-transcribe' };

  const hint = grokLanguageHint(input.language);

  if (hint !== undefined) transcription.language_hint = hint;

  return {
    type: 'session.update',
    session: {
      voice: input.voice,
      instructions: input.instructions,
      turn_detection: { type: 'server_vad' },
      tools: [askAgent],
      audio: {
        input: {
          format: opus,
          transport: 'binary',
          transcription,
        },
        output: {
          format: opus,
          transport: 'binary',
        },
      },
    },
  };
}
