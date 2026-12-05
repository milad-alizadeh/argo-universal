import { describe, expect, it } from 'vitest';
import { keepsSessionPage } from './session-page-kept';

const routes = (names: string[]): { key: string; name: string }[] =>
  names.map((name) => ({ key: name, name }));

describe('keepsSessionPage', () => {
  it('keeps the shown page and the one Back returns to', () => {
    const stack = routes(['index', '[id]-a', '[id]-b', '[id]-c']);

    expect(keepsSessionPage(stack, '[id]-c')).toBe(true);
    expect(keepsSessionPage(stack, '[id]-b')).toBe(true);
  });

  it('lets go of pages deeper than that, to be drawn again when Back reaches them', () => {
    const stack = routes(['index', '[id]-a', '[id]-b', '[id]-c', '[id]-d']);

    expect(keepsSessionPage(stack, '[id]-a')).toBe(false);
    expect(keepsSessionPage(stack, '[id]-b')).toBe(false);
  });

  it('always keeps the list at the stack root', () => {
    const stack = routes(['index', '[id]-a', '[id]-b', '[id]-c', '[id]-d']);

    expect(keepsSessionPage(stack, 'index')).toBe(true);
  });

  it('keeps a page the stack does not list', () => {
    expect(keepsSessionPage(routes(['index']), 'unknown')).toBe(true);
  });
});
