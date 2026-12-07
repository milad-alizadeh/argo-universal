import { expect, it } from 'vitest';
import { frameSize } from './screen-frame';

it('scales a Retina display down to 1,280 on its long side', () => {
  expect(frameSize(3_456, 2_234)).toEqual({ width: 1_280, height: 827 });
});

it('keeps a portrait phone screen’s long side at 1,280', () => {
  expect(frameSize(1_206, 2_622)).toEqual({ width: 589, height: 1_280 });
});

it('never scales a small frame up', () => {
  expect(frameSize(800, 600)).toEqual({ width: 800, height: 600 });
});
