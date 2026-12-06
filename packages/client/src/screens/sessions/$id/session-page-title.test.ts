import { expect, it } from 'vitest';
import { sessionPageTitle, withListedTitle } from './session-page-title';

const listed = 'Fix the failing build';

it('titles an opening Session with the title its Sessions list row showed', () => {
  expect(sessionPageTitle(withListedTitle({ state: 'opening' }, listed))).toBe(
    listed,
  );
});

it('titles an opening Session no list showed as a Session', () => {
  expect(sessionPageTitle(withListedTitle({ state: 'opening' }))).toBe(
    'Session',
  );
});

it('leaves a failed Session as it is', () => {
  expect(withListedTitle({ state: 'failed' }, listed)).toEqual({
    state: 'failed',
  });
});
