import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Median RMS of the loudest 400 ms of the public GPT-Live previews ash, coral and sage, measured 2026-12-09.
 * Those are 24 kHz, the rate a live call plays, and the cues are scaled to that level. The person's volume
 * still multiplies the result.
 */
const voiceSpeechRmsDbfs = -20.7;

const matchDb = 1.5;

const windowMs = 400;

const fullScale = 32_768;

const cues = ['call-ended.wav', 'call-start.wav', 'mute.wav', 'unmute.wav'];

const assets = join(dirname(fileURLToPath(import.meta.url)), '../assets');

type CueSamples = {
  rate: number;
  samples: Int16Array;
};

function pcm(file: string): CueSamples {
  const bytes = readFileSync(join(assets, file));
  let rate = 0;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;

    if (id === 'fmt ') rate = bytes.readUInt32LE(start + 4);

    if (id === 'data') {
      const samples = new Int16Array(size / 2);

      for (let index = 0; index < samples.length; index += 1)
        samples[index] = bytes.readInt16LE(start + index * 2);

      return { rate, samples };
    }

    offset = start + size;
  }

  throw new Error(`${file} has no samples`);
}

function loudestDbfs(file: string): number {
  const { rate, samples } = pcm(file);
  const win = Math.round((rate * windowMs) / 1000);
  const step = Math.max(1, Math.floor(win / 8));
  let best = 0;

  for (let index = 0; index + win <= samples.length; index += step) {
    let sum = 0;

    for (let sample = 0; sample < win; sample += 1) {
      const value = samples[index + sample] ?? 0;
      sum += value * value;
    }

    const rms = Math.sqrt(sum / win) / fullScale;

    if (rms > best) best = rms;
  }

  return 20 * Math.log10(best);
}

describe('Conversation cue loudness', () => {
  it.each(cues)(
    '%s is about as loud as the voice, over its loudest 400 ms',
    (file) => {
      const level = loudestDbfs(file);

      expect(level).toBeGreaterThan(voiceSpeechRmsDbfs - matchDb);
      expect(level).toBeLessThan(voiceSpeechRmsDbfs + matchDb);
    },
  );
});
