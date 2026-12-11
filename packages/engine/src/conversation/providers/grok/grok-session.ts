import type { PcmSampleRate, VoiceLanguage } from '@repo/contracts';
import { pcmFormat } from './grok-pcm';
import { grokLanguageHint } from './grok-voices';

const askAgent = {
  type: 'function',
  name: 'ask_agent',
  description:
    'Only for work in the session: code, files, tasks, continuing, stopping, or answering the Agent. Not for greetings, your name, or small talk.',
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

type Pcm = ReturnType<typeof pcmFormat>;

export type GrokSessionUpdate = {
  type: 'session.update';
  session: {
    voice: string;
    instructions: string;
    reasoning: { effort: 'none' };
    turn_detection: { type: 'server_vad' };
    tools: readonly (typeof askAgent)[];
    audio: {
      input: {
        format: Pcm;
        transcription: {
          model: 'grok-transcribe';
          language_hint?: string;
        };
      };
      output: {
        format: Pcm;
      };
    };
  };
};

// The one session.update a Grok voice call sends. One function. No search, no MCP, no file search.
export function sessionUpdateOf(input: {
  instructions: string;
  voice: string;
  language: VoiceLanguage;
  sampleRate: PcmSampleRate;
}): GrokSessionUpdate {
  const transcription: GrokSessionUpdate['session']['audio']['input']['transcription'] =
    { model: 'grok-transcribe' };

  const hint = grokLanguageHint(input.language);

  if (hint !== undefined) transcription.language_hint = hint;

  const format = pcmFormat(input.sampleRate);

  return {
    type: 'session.update',
    session: {
      voice: input.voice,
      instructions: input.instructions,
      // High reasoning is the default and changes delivery from turn to turn. A call keeps one voice.
      reasoning: { effort: 'none' },
      turn_detection: { type: 'server_vad' },
      tools: [askAgent],
      audio: {
        input: {
          format,
          transcription,
        },
        output: {
          format,
        },
      },
    },
  };
}
