import { describe, expect, it } from 'vitest';
import { keepsSessionPage, sessionPagePolicy } from './session-page-kept';

const routes = (keys: string[]): { key: string }[] =>
  keys.map((key) => ({ key }));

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

describe('sessionPagePolicy', () => {
  it("lets go of deep Session pages and covered pages' live work on a phone and an iPad", () => {
    for (const wide of [false, true])
      expect(
        sessionPagePolicy({ web: false, wide, routeName: '[id]' }),
      ).toEqual({
        bounded: true,
        hideOlderPages: false,
        liveOnlyOnTop: true,
      });
  });

  it('bounds a wide web window as before, and leaves a narrow one alone', () => {
    expect(
      sessionPagePolicy({ web: true, wide: true, routeName: '[id]' }),
    ).toEqual({
      bounded: true,
      hideOlderPages: true,
      liveOnlyOnTop: false,
    });
    expect(
      sessionPagePolicy({ web: true, wide: false, routeName: '[id]' }),
    ).toEqual({
      bounded: false,
      hideOlderPages: true,
      liveOnlyOnTop: false,
    });
  });

  it('leaves the Sessions list as it is everywhere', () => {
    for (const web of [false, true])
      expect(
        sessionPagePolicy({ web, wide: false, routeName: 'index' }),
      ).toMatchObject({
        bounded: false,
        liveOnlyOnTop: false,
      });
  });
});
