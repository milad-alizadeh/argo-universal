import { describe, expect, it } from 'vitest';
import { holdsStill, rimLookOf } from './rim-look';

describe('rimLookOf', () => {
  it('tells the two voices apart by direction as well as colour', () => {
    const person = rimLookOf('listening');
    const agent = rimLookOf('talking');

    expect(person.tone).not.toBe(agent.tone);
    expect(person.direction).not.toBe(agent.direction);
    expect(person.voice).toBe('user');
    expect(agent.voice).toBe('agent');
  });

  it('rests while nobody speaks', () => {
    for (const state of ['thinking', 'connecting', 'muted'] as const)
      expect(rimLookOf(state).tone).toBeUndefined();
  });

  it('holds trouble still, in its own colour', () => {
    expect(rimLookOf('reconnecting')).toEqual({
      tone: 'warning',
      travels: false,
    });
    expect(rimLookOf('blocked')).toEqual({ tone: 'danger', travels: false });
  });
});

describe('holdsStill', () => {
  it('is true only for a light that does not travel', () => {
    expect(holdsStill('reconnecting')).toBe(true);
    expect(holdsStill('blocked')).toBe(true);
    expect(holdsStill('listening')).toBe(false);
    expect(holdsStill('thinking')).toBe(false);
  });
});
