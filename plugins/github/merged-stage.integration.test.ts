import { expect, it } from 'vitest';
import { attach } from './journey-calls-fixture';
import { caller, journey, rowSlot } from './journey-fixture';
import { changePull, idOf, openChanges, tick } from './journey-watch-fixture';

const slow = 60_000;

const redraw = { timeout: 20_000 };

it(
  'shows a pull request merged on GitHub in the Changes, the Session row and a second App within one Slot tick',
  async () => {
    const run = await journey();

    await attach(run, '#12');

    const first = openChanges(run);
    const second = openChanges(run);
    const row = openChanges(run, caller, rowSlot);

    await Promise.all([first.next(), second.next(), row.next()]);

    changePull(run, 12, { state: 'closed', merged: true });
    await tick(run);

    // A redraw can carry updated Checks or automation while the merge read is in flight.
    const merged = [{ id: idOf(12), stage: 'merged' }];

    await expect.poll(first.next, redraw).toMatchObject(merged);
    await expect.poll(second.next, redraw).toMatchObject(merged);
    await expect
      .poll(row.next, redraw)
      .toMatchObject([{ change: { stage: 'merged' } }]);
  },
  slow,
);
