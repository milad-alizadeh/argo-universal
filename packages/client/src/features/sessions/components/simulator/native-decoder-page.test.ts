import type { SimulatorFrame } from '@repo/contracts';
import { expect, it } from 'vitest';
import { decoderPage, frameScript } from './native-decoder-page';

const sps = [0, 0, 1, 0x67, 0x64, 0x00, 0x28];

const base64 = (bytes: number[]): string =>
  Buffer.from(bytes).toString('base64');

const frame = (keyframe: boolean, bytes: number[]): SimulatorFrame => ({
  width: 1206,
  height: 2622,
  keyframe,
  data: base64(bytes),
});

it('hands the page the codec a keyframe carries, since only the keyframe has the parameter sets', () => {
  const script = frameScript(frame(true, [...sps, 0, 0, 1, 0x65]));

  expect(script).toContain('"codec":"avc1.640028"');
  expect(script).toContain('"keyframe":true');
  expect(script.endsWith('true;')).toBe(true);
});

it('hands a delta frame over with no codec', () => {
  const script = frameScript(frame(false, [0, 0, 1, 0x41, 1, 2]));

  expect(script).not.toContain('codec');
  expect(script).toContain('"keyframe":false');
});

it('draws on a canvas that fills the page and decodes with WebCodecs', () => {
  const page = decoderPage();

  expect(page).toContain('<canvas');
  expect(page).toContain('new VideoDecoder');
  expect(page).toContain("format: 'annexb'");
});
