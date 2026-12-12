import { describe, expect, it } from 'vitest';
import { grokInstructions } from './grok-instructions';
import { sessionUpdateOf } from './grok-session';

const update = sessionUpdateOf({
  instructions: grokInstructions({
    offer: 'offer',
    briefing: 'The briefing comes last.',
    instructions: 'Be brief.',
    opening: 'Say hello.',
    filler: false,
  }),
  voice: 'rex',
  language: 'fr',
  sampleRate: 48000,
});

describe('a Grok voice session', () => {
  it('sends one function, PCM16 at the given rate, and the briefing last', () => {
    const session = update.session;
    const { tools } = session;
    const text = JSON.stringify(update);

    expect(update.type).toBe('session.update');
    expect(tools.map((tool) => tool.type)).toEqual(['function']);
    expect(tools[0]?.name).toBe('ask_agent');
    expect(session.voice).toBe('rex');
    expect(session.turn_detection).toEqual({ type: 'server_vad' });
    expect(text).not.toContain('web_search');
    expect(text).not.toContain('x_search');
    expect(text).not.toContain('file_search');
    expect(text).not.toContain('"mcp"');
    expect(text).toContain('"type":"audio/pcm"');
    expect(text).toContain('"rate":48000');
    expect(text).not.toContain('audio/opus');
    expect(text).not.toContain('transport');
    expect(text).toContain('grok-transcribe');
    expect(text).toContain('"language_hint":"fr"');
    expect(
      String(session.instructions).endsWith('The briefing comes last.'),
    ).toBe(true);
    expect(session.reasoning).toEqual({ effort: 'none' });
    expect(text).toContain('Say nothing when you hand work over');
    expect(text).toContain('Agent update:');
    expect(text).toContain('Briefly summarize it aloud');
    expect(text).not.toContain('The reply is spoken for you');
    expect(text).toContain(
      'Never say you are passing, handing, or sending work to an Agent',
    );
    expect(text).not.toContain('say one short line');
    expect(text).toContain(
      'Answer greetings, who you are, and small talk yourself, as Argo',
    );
    expect(text).toContain('Not for greetings, your name, or small talk');
    expect(text).not.toContain("Say the Agent's answer");
    expect(text).toContain('Say hello.');
  });

  it('leaves the language hint out when the language is auto', () => {
    const auto = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'auto',
      sampleRate: 24000,
    });

    expect(JSON.stringify(auto)).not.toContain('language_hint');
  });

  it('sends a documented language and omits a code xAI does not list', () => {
    const chinese = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'zh',
      sampleRate: 24000,
    });

    const dutch = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'nl',
      sampleRate: 24000,
    });

    const spanish = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'es',
      sampleRate: 24000,
    });

    expect(JSON.stringify(chinese)).toContain('"language_hint":"zh"');
    expect(JSON.stringify(dutch)).not.toContain('language_hint');
    expect(JSON.stringify(spanish)).not.toContain('language_hint');
  });

  it('allows natural acknowledgment when filler is enabled', () => {
    const withFiller = grokInstructions({
      offer: 'offer',
      briefing: 'Briefing.',
      filler: true,
    });

    expect(withFiller).toContain('briefly acknowledge');
    expect(withFiller).not.toContain('Call ask_agent without speaking');
  });
});
