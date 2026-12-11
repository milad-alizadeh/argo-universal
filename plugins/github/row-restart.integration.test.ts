import type { SessionRowItem } from '@argo/plugin-kit';
import { expect, it } from 'vitest';
import { pullOf } from './github-fixture';
import { attachAsPerson, attributedRowItemsOf } from './journey-calls-fixture';
import { journey, restart, type Journey } from './journey-fixture';
import { openChanges, stallGitHub } from './journey-watch-fixture';

const slow = 30_000;

const wait = 10_000;

const repository = 'owner/repository';

const icon = { sf: 'arrow.triangle.pull', material: 'merge_type' } as const;

const rowOf = async (run: Journey): Promise<object[]> =>
  (await attributedRowItemsOf(run)).map(({ item }) => item);

const openRow = (title: string): SessionRowItem => ({
  icon,
  text: '#7',
  tone: 'success',
  tooltip: `${title} · Open`,
  change: { stage: 'open' },
});

it(
  'draws the row as it was last read straight after a restart while GitHub is slow, then what the open Session reads',
  async () => {
    const run = await journey();

    run.github.pulls.set(...pullOf(repository, 7, { title: 'Slow one' }));
    await attachAsPerson(run, '#7');
    await restart(run);

    const answer = await stallGitHub(run);

    run.github.pulls.set(...pullOf(repository, 7, { title: 'Renamed' }));

    // The record outlives the worker, so the row never waits on GitHub and never falls back to a bare number.
    expect(await rowOf(run)).toEqual([openRow('Slow one')]);

    answer();
    // A row never asks GitHub (ADR-0052); opening the Session's Changes reads it, and the row follows the record.
    openChanges(run)
      .next()
      .catch(() => {});

    await expect
      .poll(() => rowOf(run), { timeout: wait })
      .toEqual([openRow('Renamed')]);
  },
  slow,
);
