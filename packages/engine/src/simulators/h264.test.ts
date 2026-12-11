import { expect, it } from 'vitest';
import { isKeyframe } from './h264';

it('reads a parameter set or an IDR slice as a keyframe', () => {
  expect(isKeyframe(new Uint8Array([0, 0, 0, 1, 0x67, 0x42]))).toBe(true);
  expect(isKeyframe(new Uint8Array([0, 0, 1, 0x65, 0x88]))).toBe(true);
});

it('reads any other slice as a delta frame', () => {
  expect(isKeyframe(new Uint8Array([0, 0, 0, 1, 0x41, 0x9a]))).toBe(false);
  expect(isKeyframe(new Uint8Array([]))).toBe(false);
});
