import { expect, it } from 'vitest';
import {
  newScope,
  promptTo,
  runs,
  scoped,
  sessionCaller,
  startIn,
} from './scope-fixtures';

// Two Sessions prompting each other back and forth through one scope, with no user in it.
const backAndForth = async (hops: number): Promise<string[]> => {
  const scope = newScope();
  const outcomes: string[] = [];

  for (let hop = 0; hop < hops; hop += 1) {
    const [from, to] =
      hop % 2 === 0 ? ['caller', 'unrelated'] : ['unrelated', 'caller'];

    outcomes.push(
      (await scoped(promptTo(to), sessionCaller(from), scope)).outcome,
    );
  }

  return outcomes;
};

it('starts and prompts at any depth of delegation', async () => {
  expect((await scoped(startIn('p1'), sessionCaller('deep'))).outcome).toBe(
    runs,
  );
  expect(
    (await scoped(promptTo('deep'), sessionCaller('middle'))).outcome,
  ).toBe(runs);
});

it('lets two Sessions prompt each other back and forth with no chain limit', async () => {
  expect(await backAndForth(25)).toEqual(
    Array.from({ length: 25 }, () => runs),
  );
});

it('prompts the Session that started it, and one it is unrelated to', async () => {
  expect(
    (await scoped(promptTo('caller'), sessionCaller('started'))).outcome,
  ).toBe(runs);
  expect(
    (await scoped(promptTo('started'), sessionCaller('unrelated'))).outcome,
  ).toBe(runs);
});
