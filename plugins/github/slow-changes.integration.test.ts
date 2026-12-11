import { expect, it } from 'vitest';
import { attachAsPerson, changesOf } from './journey-calls-fixture';
import { journey, restart } from './journey-fixture';
import {
  attachedByPerson,
  changePull,
  openChanges,
  stallGitHub,
  tick,
} from './journey-watch-fixture';

const slow = 30_000;

const wait = 10_000;

it(
  'answers a Change as it was last read while GitHub is slow on the clock, then shows what GitHub answers',
  async () => {
    const run = await attachedByPerson(1);

    // Calls take a moment to reach GitHub, as on a loaded runner, so some are still on their way when it goes slow.
    run.github.latency.ms = 150;

    // An open list holds Argo's clock, which is what makes a read due.
    await openChanges(run).next();
    changePull(run, 1, { title: 'First' });
    await tick(run);
    await expect
      .poll(() => changesOf(run), { timeout: wait })
      .toMatchObject([{ title: 'First' }]);

    const answer = await stallGitHub(run);

    changePull(run, 1, { title: 'Renamed' });
    await tick(run);

    expect(await changesOf(run)).toMatchObject([{ title: 'First' }]);

    answer();

    await expect
      .poll(() => changesOf(run), { timeout: wait })
      .toMatchObject([{ title: 'Renamed' }]);
  },
  slow,
);

it(
  'answers the Changes as last read straight after a restart while GitHub is slow, then what GitHub answers',
  async () => {
    const run = await journey();

    await attachAsPerson(run, '#12');
    await restart(run);

    const answer = await stallGitHub(run);

    changePull(run, 12, { title: 'Renamed' });

    // The record outlives the worker, so the Changes are never empty while GitHub is slow.
    expect(await changesOf(run)).toMatchObject([
      { pullRequest: { number: 12 } },
    ]);

    answer();

    await expect
      .poll(() => changesOf(run), { timeout: wait })
      .toMatchObject([{ title: 'Renamed' }]);
  },
  slow,
);
