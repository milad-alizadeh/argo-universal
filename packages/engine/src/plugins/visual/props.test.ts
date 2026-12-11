import { expect, it } from 'vitest';
import { visualPropsReason } from './props';

it('checks partial Chart props field by field', () => {
  expect(visualPropsReason('Chart', { label: 'Files' }, true)).toBeUndefined();
});

it('still refuses an unknown field in partial props', () => {
  expect(visualPropsReason('Chart', { colour: 'red' }, true)).toBeDefined();
});
