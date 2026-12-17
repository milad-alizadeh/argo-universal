import { expect, it } from 'vitest';
import { operations } from '.';

it('runs every read Operation an Agent may call without asking', () => {
  const asking = Object.values(operations)
    .filter(
      ({ tier, policy }) =>
        tier === 'read' && policy !== 'person-only' && policy !== 'allow',
    )
    .map(({ id }) => id);

  expect(asking).toEqual([]);
});
