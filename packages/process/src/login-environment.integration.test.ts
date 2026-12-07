import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shellEnvironment } from './index';

const ownerExecutable = 0o700;

const limitMs = 500;

let directory: string;

// Stands in for the person's login shell and its rc files; `$4` is the command it is asked to run.
function useShell(script: string): void {
  const shell = join(directory, 'shell');
  writeFileSync(shell, `#!/bin/sh\n${script}\n`);
  chmodSync(shell, ownerExecutable);
  vi.stubEnv('SHELL', shell);
}

beforeEach((): void => {
  directory = mkdtempSync(join(tmpdir(), 'login-environment-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach((): void => {
  rmSync(directory, { recursive: true, force: true });
});

it('reads the PATH the login shell sets', async (): Promise<void> => {
  useShell('export PATH="/from/rc:/usr/bin"\neval "$4"');

  expect((await shellEnvironment(directory)).PATH).toBe('/from/rc:/usr/bin');
});

it('keeps this environment when the login shell fails', async (): Promise<void> => {
  useShell('exit 3');

  expect((await shellEnvironment(directory)).PATH).toBe(process.env.PATH);
});

// The `sleep` outlives its shell and holds the shell's output, as a hanging rc file's program would.
it('stops waiting for a login shell that hangs, and keeps this environment', async (): Promise<void> => {
  useShell("trap '' TERM\nsleep 20");

  const started = Date.now();
  const environment = await shellEnvironment(directory, limitMs);

  expect(environment.PATH).toBe(process.env.PATH);
  expect(Date.now() - started).toBeLessThan(5000);
});
