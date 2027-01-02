import { expect, it } from 'vitest';
import { backendRows } from './simulator-backend-rows';

it('offers no choice when the Server has only Apple’s Simulator', () => {
  expect(backendRows({})).toEqual([]);
  expect(backendRows({ backend: 'apple', backends: ['apple'] })).toEqual([]);
});

it('checks the backend the Checkout uses', () => {
  expect(
    backendRows({ backend: 'peach', backends: ['apple', 'peach'] }),
  ).toEqual([
    { backend: 'apple', label: 'Apple Simulator', selected: false },
    { backend: 'peach', label: 'Peach', selected: true },
  ]);
});
