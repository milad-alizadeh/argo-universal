import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Every Conversation cue is normalized to -16.0 LUFS (true peak <= -1.5 dBTP), matching the +6 dB boosted voice stream
 * and the Settings speaker test chime. At -16.0 LUFS the loudest 400 ms RMS of these short earcons sits around -12.2 dBFS.
 */
const targetLoudest400MsRmsDbfs = -12.2;

const matchDb = 1.0;

const peakCeilingDbfs = -1.0;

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

function peakDbfs(file: string): number {
  const { samples } = pcm(file);
  let peak = 0;

  for (const value of samples) {
    const magnitude = Math.abs(value) / fullScale;

    if (magnitude > peak) peak = magnitude;
  }

  return 20 * Math.log10(peak);
}

describe('Conversation cue loudness', () => {
  it.each(cues)('%s sits at the -16 LUFS target without clipping', (file) => {
    const level = loudestDbfs(file);
    const peak = peakDbfs(file);

    expect(level).toBeGreaterThan(targetLoudest400MsRmsDbfs - matchDb);
    expect(level).toBeLessThan(targetLoudest400MsRmsDbfs + matchDb);
    expect(peak).toBeLessThanOrEqual(peakCeilingDbfs);
  });
});
