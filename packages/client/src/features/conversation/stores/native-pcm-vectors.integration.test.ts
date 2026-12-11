import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { base64Pcm16ToFloat32, float32ToBase64Pcm16 } from './pcm-audio';

// The Swift PCM path is tested against this file; it is regenerated here, so a phone sends what a browser sends.
const fixturePath = new URL(
  '../../../../../../apps/universal-app/modules/argo-pcm-voice/fixtures/pcm-vectors.json',
  import.meta.url,
);

const encoded = [
  [0, 0.5, -0.5, 0.25, -0.75],
  [1, -1, 1.5, -1.5],
  [0.1, -0.1, 0.3333],
];

// Bytes no encoder writes: the extremes, and an odd last byte, which plays nothing.
const decoded = ['AIA=', '/38=', 'AAABAP//AA=='];

type PcmVectors = {
  encode: { samples: number[]; base64: string }[];
  decode: { base64: string; samples: number[] }[];
};

function generated(): PcmVectors {
  return {
    encode: encoded.map((samples) => ({
      samples: [...Float32Array.from(samples)],
      base64: float32ToBase64Pcm16(Float32Array.from(samples)),
    })),
    decode: decoded.map((base64) => ({
      base64,
      samples: [...base64Pcm16ToFloat32(base64)],
    })),
  };
}

// Compared as values: the formatter lays the file's number arrays out its own way.
it('keeps the native PCM fixture equal to what a browser sends and plays', () => {
  const wanted = generated();

  if (process.env['UPDATE_NATIVE_FIXTURE'])
    writeFileSync(fixturePath, `${JSON.stringify(wanted, undefined, 2)}\n`);
  expect(JSON.parse(readFileSync(fixturePath, 'utf8'))).toEqual(wanted);
});
