const millisecondsPerSecond = 1000;

const turn = Math.PI * 2;

// Syllables a second, and how the phrase swells and falls over a few seconds.
const syllableRate = 2.2;

const phraseRate = 0.7;

// How far apart the voice's syllables fall from the person's, so the two sides never move as one.
const voiceLag = 0.37;

// How loud speech is at this moment, from 0 to 1: syllables inside a phrase that swells and falls.
function envelopeAt(seconds: number): number {
  const syllable = Math.max(0, Math.sin(seconds * syllableRate * turn));
  const phrase = (Math.sin(seconds * phraseRate * turn) + 1) / 2;

  return Math.sqrt(syllable) * (0.35 + 0.65 * phrase);
}

const now = (): number => performance.now() / millisecondsPerSecond;

// Speech-like levels for Storybook without opening the microphone.
export const syntheticVoiceLevel = (): number =>
  Math.max(envelopeAt(now()), envelopeAt(now() + voiceLag));
