import path from 'node:path';
import { getConfig } from 'expo/config';
import { expect, test } from 'vitest';

const projectRoot = path.resolve(import.meta.dirname, '../..');

// A lazy route suspends on its first open, and React holds the empty pane for its 300 ms retry throttle (#3048).
test('the web export loads every route with the entry bundle', () => {
  const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });

  expect(exp.extra?.router?.asyncRoutes).toMatchObject({ web: false });
});
