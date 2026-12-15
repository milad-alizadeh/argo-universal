import { expect, it } from 'vitest';
import { screenInsets } from './screen-insets';

const phone = { top: 59, bottom: 34, floatingHeader: 108, stack: true };

it('keeps the Apple Calendar form and Connect above both bars', () => {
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

it('honours full bleed and individual edges', () => {
  expect(screenInsets({ ...phone, edges: [] })).toEqual({
    paddingTop: 0,
    paddingBottom: 0,
  });
  expect(screenInsets({ ...phone, edges: ['bottom'] })).toEqual({
    paddingTop: 0,
    paddingBottom: 34,
  });
  expect(screenInsets({ ...phone, edges: ['top'] })).toEqual({
    paddingTop: 108,
    paddingBottom: 0,
  });
});

it('lets a pinned footer own the bottom and an automatic scroller own both edges', () => {
  expect(screenInsets({ ...phone, footer: true })).toEqual({
    paddingTop: 108,
    paddingBottom: 0,
  });
  expect(screenInsets({ ...phone, automatic: true })).toEqual({
    paddingTop: 0,
    paddingBottom: 0,
  });
  expect(screenInsets({ ...phone, immersive: true })).toEqual({
    paddingTop: 0,
    paddingBottom: 0,
  });
});
