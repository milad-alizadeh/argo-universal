import { expect, it } from 'vitest';
import {
  chooseGithub,
  project,
  signIn,
  trackedGitHub,
  trackerPage,
} from './journey-fixture';

it('chooses a tracker without creating a view cache in a fresh store', async () => {
  const tracked = await trackedGitHub();

  await signIn(tracked);
  await chooseGithub(await trackerPage(tracked.test));

  const [cache] = tracked.test.storage.execute([
    {
      sql: "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'view_cache'",
      params: [],
      method: 'all',
    },
  ]);

  expect(cache?.rows).toEqual([]);
}, 20_000);

it('preserves old view cache data when choosing a tracker', async () => {
  const tracked = await trackedGitHub();

  const pluginId = 'issue-tracker';

  await tracked.test.plugins.setEnabled(pluginId, false);
  tracked.test.storage.execute([
    {
      sql: 'CREATE TABLE IF NOT EXISTS view_cache (project_id TEXT NOT NULL, view TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (project_id, view))',
      params: [],
      method: 'run',
    },
    {
      sql: 'INSERT INTO view_cache VALUES (?, ?, ?)',
      params: [project.id, 'open', '{"retired":true}'],
      method: 'run',
    },
  ]);
  await tracked.test.plugins.setEnabled(pluginId, true);

  await signIn(tracked);
  await chooseGithub(await trackerPage(tracked.test));

  const [cache] = tracked.test.storage.execute([
    {
      sql: 'SELECT value FROM view_cache',
      params: [],
      method: 'all',
    },
  ]);

  expect(cache?.rows).toEqual([['{"retired":true}']]);
}, 20_000);
