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
});

describe('a Grok voice session', () => {
  it('sends one function, Opus both ways, and the briefing last', () => {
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
    expect(text).toContain('audio/opus');
    expect(text).toContain('"transport":"binary"');
    expect(text).toContain('grok-transcribe');
    expect(text).toContain('"language_hint":"fr"');
    expect(
      String(session.instructions).endsWith('The briefing comes last.'),
    ).toBe(true);
    expect(text).toContain('Say nothing when you hand work over');
    expect(text).toContain('Say hello.');
  });

  it('leaves the language hint out when the language is auto', () => {
    const auto = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'auto',
    });

    expect(JSON.stringify(auto)).not.toContain('language_hint');
  });

  it('sends a documented language and omits a code xAI does not list', () => {
    const chinese = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'zh',
    });

    const dutch = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'nl',
    });

    const spanish = sessionUpdateOf({
      instructions: 'Speak.',
      voice: 'eve',
      language: 'es',
    });

    expect(JSON.stringify(chinese)).toContain('"language_hint":"zh"');
    expect(JSON.stringify(dutch)).not.toContain('language_hint');
    expect(JSON.stringify(spanish)).not.toContain('language_hint');
  });
});
