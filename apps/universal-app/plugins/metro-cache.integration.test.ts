import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

it('scopes cached Expo DOM component paths to this Checkout', () => {
  const root = resolve(import.meta.dirname, '..');

  const version = execFileSync(
    process.execPath,
    ['-e', "process.stdout.write(require('./metro.config.js').cacheVersion)"],
    {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'production' },
      encoding: 'utf8',
    },
  );

  expect(version).toContain(root);
});
