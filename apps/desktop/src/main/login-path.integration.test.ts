import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { adoptLoginShellPath } from './login-path';

const ownerExecutable = 0o700;

const directory = mkdtempSync(join(tmpdir(), 'login-path-'));

const before = process.env.PATH;

afterEach((): void => {
  process.env.PATH = before;
  rmSync(directory, { recursive: true, force: true });
});

it('gives the app the PATH its login shell sets', async (): Promise<void> => {
  const shell = join(directory, 'shell');
  writeFileSync(
    shell,
    '#!/bin/sh\nexport PATH="/from/rc:/usr/bin"\neval "$4"\n',
  );
  chmodSync(shell, ownerExecutable);
  vi.stubEnv('SHELL', shell);

  await adoptLoginShellPath();

  expect(process.env.PATH).toBe('/from/rc:/usr/bin');
});
