import { describe, expect, it } from 'vitest';
import { base64Pcm16ToFloat32, float32ToBase64Pcm16 } from './pcm-audio';

describe('PCM16 as the speech-to-speech guide converts it', () => {
  it('encodes the ends of the range and decodes them by 32768', () => {
    const encoded = float32ToBase64Pcm16(new Float32Array([0, 1, -1]));
    const decoded = base64Pcm16ToFloat32(encoded);

    expect(decoded[0]).toBe(0);
    expect(decoded[1]).toBeCloseTo(32767 / 32768);
    expect(decoded[2]).toBe(-1);
  });
});
