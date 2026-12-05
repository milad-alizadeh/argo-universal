import { expect, it } from 'vitest';
import { signedInRoot } from './journey-fixture';
import {
  advancedUntil,
  attach,
  barSlot,
  issuePage,
  itemsOf,
  until,
  watch,
} from './session-slot-fixture';

const detach = { operation: 'detach', args: { number: 42 } };

const icon = { sf: 'record.circle', material: 'adjust' };

it('draws the Issue state once GitHub answers again after the first read failed', async () => {
  const { test, github } = await signedInRoot();
  const bar = watch(test, barSlot);

  github.down(true);
  await attach(test, 'attach');

  const unloaded = await until(bar, (answer) => itemsOf(answer).length === 1);

  expect(itemsOf(unloaded)).toEqual([
    { icon, text: '#42', action: { path: issuePage }, detach },
  ]);

  github.down(false);

  const { answer, movedMs } = await advancedUntil(test, bar, (next) =>
    JSON.stringify(itemsOf(next)).includes('Open'),
  );

  // Well inside the 5-minute refresh, which would otherwise be the first to ask again.
  expect(movedMs).toBeLessThanOrEqual(30_000);
  expect(itemsOf(answer)).toEqual([
    {
      icon,
      text: '#42 · Open',
      tone: 'success',
      action: { path: issuePage },
      detach,
    },
  ]);
}, 20_000);

it('retries a visible failed Issue read without refreshing the sidebar overview', async () => {
  const { test, github } = await signedInRoot();
  const bar = watch(test, barSlot);

  const callsFor = (field: string): number =>
    github.graphqlCalls().filter(({ body }) => body.includes(field)).length;

  const issueField = 'issue(number:';

  github.down(true, issueField);
  await attach(test, 'attach');
  await until(bar, (answer) => itemsOf(answer).length === 1);
  await test.settled();

  const issues = callsFor(issueField);
  const overviews = callsFor('count0');

  expect(issues).toBeGreaterThan(0);
  expect(overviews).toBeGreaterThan(0);
  github.down(false);

  const recovered = until(bar, (answer) =>
    JSON.stringify(itemsOf(answer)).includes('Open'),
  ).then(itemsOf, () => []);

  await test.clock.advance(5_001);
  await test.settled();
  await expect.poll(() => callsFor(issueField)).toBe(issues + 1);
  expect(callsFor('count0')).toBe(overviews);
  expect(await recovered).toMatchObject([
    { text: '#42 · Open', tone: 'success' },
  ]);

  await test.clock.advance(15_000);
  await test.settled();
  expect(callsFor(issueField)).toBe(issues + 1);
  expect(callsFor('count0')).toBe(overviews);
}, 20_000);
