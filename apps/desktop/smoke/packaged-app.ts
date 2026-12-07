import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { type Browser, chromium, type Page } from 'playwright';
import { z } from 'zod';

// `ARGO_APP_PATH` points the smoke test at an installed copy, such as /Applications/Argo.app.
export const appBundle =
  process.env.ARGO_APP_PATH ??
  path.resolve(
    import.meta.dirname,
    `../out/Argo-darwin-${process.arch}/Argo.app`,
  );

const executable = path.join(appBundle, 'Contents/MacOS/Argo');

export const resources = path.join(appBundle, 'Contents/Resources');

async function availablePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();

  if (!address || typeof address === 'string') throw new Error('No test port');

  return address.port;
}

const ownerExecutable = 0o700;

const quitLimitMs = 45_000;

export interface Sandbox {
  home: string;
  env: NodeJS.ProcessEnv;
}

// A login shell whose rc file puts this Node on PATH, as the person's does.
function writeLoginShell(directory: string): string {
  const shell = path.join(directory, 'login-shell');

  writeFileSync(
    shell,
    `#!/bin/sh\nexport PATH="${path.dirname(process.execPath)}:/usr/bin:/bin"\neval "$4"\n`,
  );
  chmodSync(shell, ownerExecutable);

  return shell;
}

/*
 * Its own Server home, app data and port, so a run never meets the person's Server or App. The environment is
 * built from nothing, with the PATH a Dock launch gets.
 */
export async function createSandbox(): Promise<Sandbox> {
  const directory = mkdtempSync(path.join(tmpdir(), 'argo-app-smoke-'));
  const home = path.join(directory, 'server-home');
  const projects = path.join(directory, 'projects');
  mkdirSync(projects);

  return {
    home,
    env: {
      HOME: process.env.HOME,
      USER: process.env.USER,
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      SHELL: writeLoginShell(directory),
      ARGO_HOME: home,
      ARGO_PROJECTS_DIR: projects,
      ARGO_SERVER_PORT: String(await availablePort()),
      ARGO_USER_DATA_DIRECTORY: path.join(directory, 'user-data'),
      ARGO_BACKGROUND: '1',
    },
  };
}

// The mock keychain keeps an unsigned build from asking to read the person's Keychain.
const switches = ['--use-mock-keychain'];

export interface RunningApp {
  page: () => Promise<Page>;
  quit: () => Promise<void>;
}

function debuggerAddress(child: ChildProcess): Promise<string> {
  const { stderr } = child;

  if (!stderr) throw new Error('Argo.app has no stderr');

  return new Promise((resolve, reject): void => {
    createInterface({ input: stderr }).on('line', (line): void => {
      const url = /DevTools listening on (ws:\/\/\S+)/.exec(line)?.[1];

      if (url) resolve(url);
    });
    child.once('error', reject);
    child.once('exit', (code): void =>
      reject(new Error(`Argo.app exited (code ${code}) as it launched`)),
    );
  });
}

async function firstPage(browser: Browser): Promise<Page> {
  const context = browser.contexts()[0];

  if (!context) throw new Error('Argo.app has no browser context');

  return context.pages()[0] ?? context.waitForEvent('page');
}

async function quitProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  // A failed run can leave a dialog open, which holds the quit.
  const forced = setTimeout(() => child.kill('SIGKILL'), quitLimitMs);
  await exited;
  clearTimeout(forced);
}

// The fuses turn Node's inspector off, so the page is driven over Chromium's own debugger.
export async function launchApp(sandbox: Sandbox): Promise<RunningApp> {
  const child = spawn(executable, [...switches, '--remote-debugging-port=0'], {
    env: sandbox.env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const browser = await chromium.connectOverCDP(await debuggerAddress(child));

  return {
    page: () => firstPage(browser),
    quit: async (): Promise<void> => {
      await quitProcess(child);
      await browser.close();
    },
  };
}

// A second launch hands its arguments to the running App and exits.
export async function launchAgain(
  sandbox: Sandbox,
  link: string,
): Promise<void> {
  const child = spawn(executable, [...switches, link], {
    env: sandbox.env,
    stdio: 'ignore',
  });

  await once(child, 'exit');
}

export const commandOf = (pid: number): string =>
  execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], {
    encoding: 'utf8',
  });

const Plist = z.record(z.string(), z.json());

export const infoPlist = (): z.infer<typeof Plist> =>
  Plist.parse(
    JSON.parse(
      execFileSync(
        '/usr/bin/plutil',
        [
          '-convert',
          'json',
          '-o',
          '-',
          path.join(appBundle, 'Contents/Info.plist'),
        ],
        { encoding: 'utf8' },
      ),
    ),
  );
