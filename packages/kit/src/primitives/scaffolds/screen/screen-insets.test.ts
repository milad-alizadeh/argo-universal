import { expect, it } from 'vitest';
import { screenInsets } from './screen-insets';

const phone = { top: 59, bottom: 34, floatingHeader: 108, stack: true };

it('counts the status bar once under a floating header', () => {
  expect(screenInsets(phone)).toEqual({ paddingTop: 108, paddingBottom: 34 });
});

it('uses the device top while the transparent header is being measured', () => {
  expect(screenInsets({ ...phone, floatingHeader: 0 })).toMatchObject({
    paddingTop: 59,
  });
});

it('leaves an opaque header to the stack', () => {
  expect(screenInsets({ ...phone, floatingHeader: undefined })).toEqual({
    paddingTop: 0,
    paddingBottom: 34,
  });
});

it('keeps a headerless page inside the device edges', () => {
  expect(screenInsets({ ...phone, stack: false })).toEqual({
    paddingTop: 59,
    paddingBottom: 34,
  });
});

it.each([
  ['full bleed', { edges: [] }, [0, 0]],
  ['bottom only', { edges: ['bottom'] }, [0, 34]],
  ['top only', { edges: ['top'] }, [108, 0]],
  ['pinned footer', { footer: true }, [108, 0]],
  ['automatic scroller', { automatic: true }, [0, 0]],
  ['immersive page', { immersive: true }, [0, 0]],
] as const)('respects %s', (_label, props, [paddingTop, paddingBottom]) => {
  expect(screenInsets({ ...phone, ...props })).toEqual({
    paddingTop,
    paddingBottom,
  });
});
