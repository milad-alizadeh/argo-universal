import { expect, it } from 'vitest';
import { avcCodecOf } from './h264-codec';

it('names the codec from the SPS profile, constraints and level', () => {
  const unit = new Uint8Array([
    0, 0, 0, 1, 0x67, 0x64, 0x00, 0x28, 0xac, 0, 0, 1, 0x65,
  ]);

  expect(avcCodecOf(unit)).toBe('avc1.640028');
});

it('names no codec for a unit without an SPS', () => {
  expect(
    avcCodecOf(new Uint8Array([0, 0, 0, 1, 0x41, 0x9a, 0x00, 0x00, 0x01])),
  ).toBeUndefined();
});
