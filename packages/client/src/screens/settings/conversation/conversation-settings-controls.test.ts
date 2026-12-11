import { describe, expect, it } from 'vitest';
import {
  controlsOf,
  type ConversationSettingsControls,
} from './conversation-settings-controls';

type Recorded = { asked: string[]; controls: ConversationSettingsControls };

// What the page asked of the App, in order.
function recorded(): Recorded {
  const asked: string[] = [];

  const controls = controlsOf({
    change: (change) => asked.push(`change:${JSON.stringify(change)}`),
    setInstructions: (text) => asked.push(`instructions:${text}`),
    setConversationOptions: (change) =>
      asked.push(`options:${JSON.stringify(change)}`),
    preview: (url) => asked.push(`preview:${url}`),
    retry: () => asked.push('retry'),
  });

  return { asked, controls };
}

describe('Conversation settings controls', () => {
  it('keeps a picked voice and language for the next call', () => {
    const { asked, controls } = recorded();

    controls.onVoiceChange('sol');
    controls.onLanguageChange('en');

    expect(asked).toEqual([
      'change:{"voice":"sol"}',
      'change:{"language":"en"}',
    ]);
  });

  it('plays nothing when Conversations or the provider change', () => {
    const { asked, controls } = recorded();

    controls.onEnabledChange(false);
    controls.onProviderChange('gpt-live');

    expect(asked).toEqual([
      'change:{"enabled":false}',
      'change:{"provider":"gpt-live"}',
    ]);
  });

  it("plays a voice's sample without choosing it", () => {
    const { asked, controls } = recorded();

    controls.onPreviewVoice('https://cdn.example.com/maple.wav');

    expect(asked).toEqual(['preview:https://cdn.example.com/maple.wav']);
  });

  it('keeps the instructions and the call options', () => {
    const { asked, controls } = recorded();

    controls.onInstructionsChange('Call me Sam.');
    controls.onConversationOptionsChange({ volume: 80 });

    expect(asked).toEqual([
      'instructions:Call me Sam.',
      'options:{"volume":80}',
    ]);
  });
});
