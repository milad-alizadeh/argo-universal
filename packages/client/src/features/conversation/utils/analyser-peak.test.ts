import { describe, expect, it } from 'vitest';
import { peakOf } from './analyser-peak';

describe('analyser peak', () => {
  it('reads the loudest frequency, from 0 to 1', () => {
    expect(peakOf([0, 0])).toBe(0);
    expect(peakOf([10, 255, 10])).toBe(1);
    expect(peakOf([32, 51, 20])).toBeCloseTo(0.2);
  });
});
