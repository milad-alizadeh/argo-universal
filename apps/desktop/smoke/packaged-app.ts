import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { productName } from '@repo/contracts/product-identity';
import { type Browser, chromium, type Page } from 'playwright';
import { z } from 'zod';
import { appFile } from '../scripts/signed-app';

// `ARGO_APP_PATH` points the smoke test at an installed copy, such as /Applications/Argo.app.
export const appBundle =
  process.env.ARGO_APP_PATH ??
  path.resolve(
    import.meta.dirname,
    `../out/${productName}-darwin-${process.arch}/${appFile}`,
  );

const executable = path.join(appBundle, 'Contents/MacOS', productName);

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

const launchLimitMs = 60_000;

export interface Sandbox {
  home: string;
  env: NodeJS.ProcessEnv;
  // Each `node` command run from the login shell's PATH, whether or not it stayed running.
  nodeRuns: () => string[];
  remove: () => void;
}

function writeScript(file: string, body: string): string {
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, ownerExecutable);

  return file;
}

// A login shell whose rc file puts a `node` on PATH, as the person's does; this one notes what it is asked to run.
function writeLoginShell(directory: string, nodeLog: string): string {
  const bin = path.join(directory, 'bin');
  mkdirSync(bin);
  writeScript(
    path.join(bin, 'node'),
    `echo "$@" >> "${nodeLog}"\nexec "${process.execPath}" "$@"`,
  );

  return writeScript(
    path.join(directory, 'login-shell'),
    `export PATH="${bin}:/usr/bin:/bin"\neval "$4"`,
  );
}

/*
 * Its own Server home, app data and port, so a run never meets the person's Server or App. The environment is
 * built from nothing, with the PATH a Dock launch gets.
 */
export async function createSandbox(): Promise<Sandbox> {
  const directory = mkdtempSync(path.join(tmpdir(), 'argo-app-smoke-'));
  const home = path.join(directory, 'server-home');
  const projects = path.join(directory, 'projects');
  const nodeLog = path.join(directory, 'node-runs.log');
  mkdirSync(projects);

  return {
    home,
    env: {
      HOME: process.env.HOME,
      USER: process.env.USER,
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      SHELL: writeLoginShell(directory, nodeLog),
      ARGO_HOME: home,
      ARGO_PROJECTS_DIR: projects,
      ARGO_SERVER_PORT: String(await availablePort()),
      ARGO_USER_DATA_DIRECTORY: path.join(directory, 'user-data'),
      ARGO_BACKGROUND: '1',
    },
    nodeRuns: () =>
      existsSync(nodeLog) ? readFileSync(nodeLog, 'utf8').split('\n') : [],
    remove: () => rmSync(directory, { recursive: true, force: true }),
  };
}

// For a child that is laid over this process's environment: removes all of it, leaving the sandbox's.
export const onlyEnvironment = (sandbox: Sandbox): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(
    Object.keys(process.env).map((name) => [name, undefined]),
  ),
  ...sandbox.env,
});

// The mock keychain keeps a run from asking to read the person's Keychain.
const switches = ['--use-mock-keychain'];

export interface RunningApp {
  page: () => Promise<Page>;
  quit: () => Promise<void>;
}

function debuggerAddress(child: ChildProcess): Promise<string> {
  const { stderr } = child;

  if (!stderr) throw new Error('Argo.app has no stderr');

  return new Promise((resolve, reject): void => {
    const late = setTimeout(
      () => reject(new Error('Argo.app opened no debugger in time')),
      launchLimitMs,
    );

    createInterface({ input: stderr }).on('line', (line): void => {
      const url = /DevTools listening on (ws:\/\/\S+)/.exec(line)?.[1];

      if (!url) return;
      clearTimeout(late);
      resolve(url);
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

// A launch that fails leaves no app behind; a dialog it opened would hold a polite quit.
async function connect(child: ChildProcess): Promise<Browser> {
  try {
    return await chromium.connectOverCDP(await debuggerAddress(child), {
      timeout: launchLimitMs,
    });
  } catch (error) {
    child.kill('SIGKILL');
    throw error;
  }
}

// The fuses turn Node's inspector off, so the page is driven over Chromium's own debugger.
export async function launchApp(sandbox: Sandbox): Promise<RunningApp> {
  const child = spawn(executable, [...switches, '--remote-debugging-port=0'], {
    env: sandbox.env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  const browser = await connect(child);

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

  try {
    await once(child, 'exit', { signal: AbortSignal.timeout(launchLimitMs) });
  } catch (error) {
    child.kill('SIGKILL');
    throw new Error('The second launch did not exit', { cause: error });
  }
}

const initializeRequest = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'argo-app-smoke', version: '1' },
  },
};

// The part of the MCP initialize answer the smoke test reads.
const InitializeAnswer = z.object({
  id: z.number(),
  result: z.object({ serverInfo: z.object({ name: z.string() }) }),
});

type InitializeAnswer = z.infer<typeof InitializeAnswer>;

// Longer stderr lines are tsx's minified bundle, printed above the error it throws.
const longestErrorLine = 500;

// The lines of a process's stderr that name an error, read when asked.
function errorLines(stderr: Readable): () => string {
  let output = '';

  stderr.on('data', (chunk: Buffer): void => {
    output += chunk.toString();
  });

  return () =>
    output
      .split('\n')
      .filter((line) => /Error/.test(line) && line.length < longestErrorLine)
      .join('\n');
}

/*
 * Starts `argo mcp` from the app's CLI as an Agent does and sends it an MCP initialize. Answers its first reply,
 * or rejects with the errors it wrote to stderr when it exits first.
 */
export async function mcpInitialize(
  sandbox: Sandbox,
): Promise<InitializeAnswer> {
  const child = spawn(
    process.execPath,
    [path.join(resources, 'cli/bin/argo.mjs'), 'mcp'],
    {
      cwd: path.dirname(sandbox.home),
      env: onlyEnvironment(sandbox),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  const errors = errorLines(child.stderr);
  const { stdin, stdout } = child;
  const lines = createInterface({ input: stdout });

  try {
    return await new Promise((resolve, reject): void => {
      const fail = (reason: string): void =>
        reject(new Error(`argo mcp ${reason}\n${errors()}`));

      const late = setTimeout(
        () => fail('did not answer in time'),
        launchLimitMs,
      );

      lines.once('line', (line): void => {
        clearTimeout(late);

        try {
          resolve(InitializeAnswer.parse(JSON.parse(line)));
        } catch (error) {
          reject(error);
        }
      });
      child.once('error', reject);
      child.once('exit', (code): void => {
        clearTimeout(late);
        fail(`exited (code ${code})`);
      });
      // A CLI that has already died closes its stdin; the exit says why.
      stdin.once('error', () => {});
      stdin.write(`${JSON.stringify(initializeRequest)}\n`);
    });
  } finally {
    lines.close();
    await quitProcess(child);
  }
}

export const commandOf = (pid: number): string =>
  execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], {
    encoding: 'utf8',
  });
