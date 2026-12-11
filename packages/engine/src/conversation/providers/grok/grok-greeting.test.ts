import { describe, expect, it } from 'vitest';
import { staysWithVoice } from './grok-greeting';

describe('a greeting stays with the voice', () => {
  it('keeps a bare greeting, a name question, and small talk', () => {
    const kept = [
      'Hello',
      'Hello.',
      'HELLO!',
      'hi there',
      'hey',
      'hiya',
      'howdy',
      'good morning',
      'good afternoon',
      'good evening',
      'how are you',
      'how are you doing?',
      "how's it going",
      'How’s it going?',
      'who are you',
      "what's your name",
      'what is your name?',
    ];

    expect(kept.filter((text) => !staysWithVoice(text))).toEqual([]);
  });

  it('still hands work, a short answer, stop, and hang up to the Agent', () => {
    const handed = [
      '',
      'yes',
      'Yeah.',
      'okay',
      'stop',
      'goodbye',
      'hang up',
      'continue',
      'hello can you fix the bug',
      'Hello, fix the login',
    ];

    expect(handed.filter((text) => staysWithVoice(text))).toEqual([]);
  });
});
