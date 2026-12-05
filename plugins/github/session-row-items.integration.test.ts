import { expect, it, onTestFinished } from 'vitest';
import { pullOf } from './github-fixture';
import { attach, attributedRowItemsOf, detach } from './journey-calls-fixture';
import { caller, journey, rowSlot } from './journey-fixture';

const slow = 30_000;

const repository = 'owner/repository';

const icon = { sf: 'arrow.triangle.pull', material: 'merge_type' };

const refreshMs = 60_000;

it(
  "fills the Session row with each attached pull request's number, in the stage's tone, with its title and stage",
  async () => {
    const run = await journey();

    run.github.pulls.set(...pullOf(repository, 1, { title: 'Open one' }));
    run.github.pulls.set(
      ...pullOf(repository, 2, {
        title: 'Merged one',
        state: 'closed',
        merged: true,
      }),
    );
    run.github.pulls.set(
      ...pullOf(repository, 3, { title: 'Closed one', state: 'closed' }),
    );

    for (const number of [2, 1, 3]) await attach(run, `#${number}`);

    expect(await attributedRowItemsOf(run)).toEqual([
      {
        pluginId: 'github',
        item: {
          icon,
          text: '#2',
          tone: 'done',
          tooltip: 'Merged one · Merged',
          change: { stage: 'merged' },
        },
      },
      {
        pluginId: 'github',
        item: {
          icon,
          text: '#1',
          tone: 'success',
          tooltip: 'Open one · Open',
          change: { stage: 'open' },
        },
      },
      {
        pluginId: 'github',
        item: {
          icon,
          text: '#3',
          tone: 'danger',
          tooltip: 'Closed one · Closed',
          change: { stage: 'closed' },
        },
      },
    ]);
  },
  slow,
);

it(
  'keeps the number of a pull request GitHub can no longer be read for, with the details last read',
  async () => {
    const run = await journey();

    run.github.pulls.set(...pullOf(repository, 5, { title: 'Known' }));
    await attach(run, '#5');
    await attributedRowItemsOf(run);

    run.github.failWith.status = 500;
    await run.test.clock.advance(refreshMs);

    expect(await attributedRowItemsOf(run)).toMatchObject([
      { item: { text: '#5', tone: 'success', tooltip: 'Known · Open' } },
    ]);
  },
  slow,
);

it(
  'keeps what attach read of a pull request GitHub no longer shows',
  async () => {
    const run = await journey();

    run.github.pulls.set(...pullOf(repository, 6, { title: 'Gone' }));
    await attach(run, '#6');
    run.github.pulls.delete(`${repository}#6`);
    await run.test.clock.advance(refreshMs);

    const items = await attributedRowItemsOf(run);

    expect(items.map(({ item }) => item)).toEqual([
      {
        icon,
        text: '#6',
        tone: 'success',
        tooltip: 'Gone · Open',
        change: { stage: 'open' },
      },
    ]);
  },
  slow,
);

it(
  'has no action, as there is no Plugin page for pull requests',
  async () => {
    const run = await journey();

    await attach(run, '#12');

    const [first] = await attributedRowItemsOf(run);

    expect(first?.item).not.toHaveProperty('action');
  },
  slow,
);

it(
  'puts the pull requests before the Issue tracker items when both fill the row',
  async () => {
    const run = await journey();

    await attach(run, '#12');
    await run.test.operations.run({
      name: 'attach',
      pluginId: 'issue-tracker',
      params: { number: 42 },
      caller,
    });

    const items = await attributedRowItemsOf(run);

    expect(items.map(({ pluginId, item }) => [pluginId, item])).toMatchObject([
      ['github', { text: '#12' }],
      ['issue-tracker', { text: '#42' }],
    ]);
  },
  slow,
);

it(
  'drops a pull request from the row once it is detached',
  async () => {
    const run = await journey();

    await attach(run, '#12');
    await detach(run, '#12');

    expect(await attributedRowItemsOf(run)).toEqual([]);
  },
  slow,
);

it(
  'redraws the subscribed Session row after attaching a merged pull request',
  async () => {
    const run = await journey();

    run.github.pulls.set(
      ...pullOf(repository, 18, { state: 'closed', merged: true }),
    );
    const controller = new AbortController();
    onTestFinished(() => controller.abort());

    const updates = run.test.slotItems(
      { slotId: rowSlot, contexts: [caller] },
      { signal: controller.signal },
    );

    expect(
      (await updates.next()).value?.[caller.sessionId]?.items ?? [],
    ).toEqual([]);

    await attach(run, '#18');

    expect(
      (await updates.next()).value?.[caller.sessionId]?.items,
    ).toMatchObject([
      {
        pluginId: 'github',
        item: { text: '#18', change: { stage: 'merged' } },
      },
    ]);
  },
  slow,
);
