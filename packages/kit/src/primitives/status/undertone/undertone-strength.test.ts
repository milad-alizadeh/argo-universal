import { describe, expect, it } from 'vitest';
import {
  coreScale,
  coreStrength,
  heard,
  washStrength,
} from './undertone-strength';

describe('heard', () => {
  it("counts the room's noise as silence", () => {
    expect(heard(0.03)).toBe(0);
  });

  it('keeps a voice as it is, and never past full', () => {
    expect(heard(0.4)).toBe(0.4);
    expect(heard(1.3)).toBe(1);
  });
});

describe('a light that follows a level', () => {
  it('keeps a trace of its wash in silence, and no core', () => {
    expect(washStrength(0, false)).toBeGreaterThan(0);
    expect(washStrength(0, false)).toBeLessThan(0.5);
    expect(coreStrength(0, false)).toBe(0);
  });

  it('is full at a full level', () => {
    expect(washStrength(1, false)).toBe(1);
    expect(coreStrength(1, false)).toBe(1);
    expect(coreScale(1)).toBe(1);
  });

  it('grows with the level', () => {
    expect(coreScale(0)).toBeLessThan(coreScale(0.5));
    expect(washStrength(0.2, false)).toBeLessThan(washStrength(0.8, false));
  });
});

describe('a light that breathes', () => {
  it('stays faint at both ends of a breath', () => {
    expect(washStrength(0, true)).toBeGreaterThan(0);
    expect(washStrength(1, true)).toBeLessThan(0.6);
    expect(coreStrength(0, true)).toBeGreaterThan(0);
    expect(coreStrength(1, true)).toBeLessThan(0.6);
  });
});
