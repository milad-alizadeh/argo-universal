import path from 'node:path';
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';
import {
  supervisorCommand,
  supervisorStopGraceMs,
} from '@repo/cli/supervisor-command';
import type { ServerAddress } from '@repo/contracts';
import {
  readControlToken,
  readServerAddress,
} from '@repo/engine/server-runtime';
import { isAlive, startService, stopProcess } from '@repo/process';
import type { Page } from 'playwright';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkSignedApp, infoPlist } from '../scripts/signed-app';
import {
  appBundle,
  commandOf,
  createSandbox,
  launchAgain,
  launchApp,
  mcpInitialize,
  onlyEnvironment,
  resources,
  type RunningApp,
  type Sandbox,
} from './packaged-app';

const OpenAnswer = z.object({
  result: z.object({
    data: z.object({ result: z.object({ link: z.string() }) }),
  }),
});

// A Screen link on this sandbox's Server, as `app.open` writes it.
async function sessionsLink(sandbox: Sandbox): Promise<string> {
  const address = readServerAddress(sandbox.home);

  const response = await fetch(
    `http://127.0.0.1:${address?.port}/trpc/operations.run`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await readControlToken(sandbox.home)}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        id: 'app.open',
        params: { destination: { screen: 'sessions' } },
        wait: true,
      }),
    },
  );

  return OpenAnswer.parse(await response.json()).result.data.result.link;
}

// The window shows the web export, which names the Server's computer once it hears from it.
async function loadsWebExport(app: RunningApp): Promise<Page> {
  const page = await app.page();
  await page.waitForURL(/^app:\/\/app\//);
  await page.getByText(/^Server running on /).waitFor({ timeout: 60_000 });

  return page;
}

async function publishedServer(sandbox: Sandbox): Promise<ServerAddress> {
  await expect
    .poll(() => readServerAddress(sandbox.home), { timeout: 60_000 })
    .not.toBeNull();
  const address = readServerAddress(sandbox.home);

  if (!address) throw new Error('The Server published no address');

  return address;
}

describe('the built bundle', () => {
  it('is signed by the iOS App’s team, with everything it carries sealed', () => {
    expect(() => checkSignedApp(appBundle)).not.toThrow();
  });

  it('is named Argo', () => {
    expect(infoPlist(appBundle)).toMatchObject({
      CFBundleName: 'Argo',
      CFBundleDisplayName: 'Argo',
    });
  });

  it('needs macOS 15 or later', () => {
    expect(infoPlist(appBundle)).toMatchObject({
      LSMinimumSystemVersion: '15.0',
    });
  });

  it('says why it listens', () => {
    expect(infoPlist(appBundle)).toMatchObject({
      NSMicrophoneUsageDescription:
        'Argo listens through the microphone while you talk in a Conversation.',
    });
  });

  it('opens argo:// links', () => {
    expect(infoPlist(appBundle)).toMatchObject({
      CFBundleURLTypes: [
        { CFBundleURLName: 'Argo', CFBundleURLSchemes: ['argo'] },
      ],
    });
  });

  it('keeps every fuse', async () => {
    expect(await getCurrentFuseWire(appBundle)).toMatchObject({
      [FuseV1Options.RunAsNode]: FuseState.DISABLE,
      [FuseV1Options.EnableCookieEncryption]: FuseState.ENABLE,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: FuseState.DISABLE,
      [FuseV1Options.EnableNodeCliInspectArguments]: FuseState.DISABLE,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: FuseState.ENABLE,
      [FuseV1Options.OnlyLoadAppFromAsar]: FuseState.ENABLE,
    });
  });
});

describe('the CLI it carries', () => {
  let sandbox: Sandbox;

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(() => sandbox.remove());

  // An Agent's Argo MCP server, run outside the repository with none of its node_modules to fall back on.
  it('answers an MCP initialize', async () => {
    const answer = await mcpInitialize(sandbox);

    expect(answer).toMatchObject({
      id: 1,
      result: { serverInfo: { name: 'argo' } },
    });
  });
});

// The Supervisors the App itself tried to start, including one that lost the lock and exited.
const supervisorStarts = (sandbox: Sandbox): string[] =>
  sandbox.nodeRuns().filter((run) => run.endsWith('argo.mjs server'));

interface DockLaunch {
  sandbox: () => Sandbox;
  // Starts the App without waiting for its window.
  open: () => Promise<void>;
  launch: () => Promise<Page>;
  quit: () => Promise<void>;
}

// A sandbox for each test, with whatever it left running stopped after it.
function useDockLaunch(): DockLaunch {
  let sandbox: Sandbox;
  let app: RunningApp | undefined;

  const open = async (): Promise<void> => {
    app = await launchApp(sandbox);
  };

  const quit = async (): Promise<void> => {
    await app?.quit();
    app = undefined;
  };

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await quit();
    const left = readServerAddress(sandbox.home);

    if (left) await stopProcess(left.pid, supervisorStopGraceMs);
    sandbox.remove();
  });

  const launch = async (): Promise<Page> => {
    app = await launchApp(sandbox);

    return loadsWebExport(app);
  };

  return { sandbox: () => sandbox, open, launch, quit };
}

describe('a launch with the PATH the Dock gives', () => {
  const dock = useDockLaunch();

  it('starts the Server it carries', async () => {
    await dock.open();
    const server = await publishedServer(dock.sandbox());

    expect(commandOf(server.pid)).toContain(path.join(resources, 'runtime'));
  });

  it('loads the web export', async () => {
    const page = await dock.launch();

    expect(page.url()).toMatch(/^app:\/\/app\//);
  });

  // The app data folder follows this name, which the development App shares.
  it('keeps its data where the development App does', async () => {
    const page = await dock.launch();

    expect(await page.evaluate(() => navigator.userAgent)).toContain(
      'ArgoUniversal/',
    );
  });

  it('opens a Screen link a second launch carries', async () => {
    const page = await dock.launch();
    const link = await sessionsLink(dock.sandbox());

    await launchAgain(dock.sandbox(), link.replace(/sessions$/, 'settings'));
    await page.waitForURL(/\/settings/);

    expect(page.url()).toMatch(/^app:\/\/app\/settings/);
  });

  it('stops the Server it started as it quits', async () => {
    await dock.launch();
    const server = await publishedServer(dock.sandbox());

    await dock.quit();

    await expect
      .poll(() => isAlive(server.pid), { timeout: supervisorStopGraceMs })
      .toBe(false);
    expect(supervisorStarts(dock.sandbox())).toHaveLength(1);
  });
});

describe('a launch with a Supervisor already running', () => {
  const dock = useDockLaunch();
  let supervisor: ReturnType<typeof startService>;
  let running: ServerAddress;

  beforeEach(async () => {
    const cli = path.join(resources, 'cli');
    supervisor = startService(
      supervisorCommand(cli, onlyEnvironment(dock.sandbox())),
    );
    running = await publishedServer(dock.sandbox());
  });

  afterEach(() => supervisor.stop(supervisorStopGraceMs));

  it('adopts it', async () => {
    await dock.launch();
    await dock.quit();

    expect(readServerAddress(dock.sandbox().home)).toEqual(running);
    expect(supervisorStarts(dock.sandbox())).toEqual([]);
  });

  it('leaves it running as it quits', async () => {
    await dock.launch();

    await dock.quit();

    expect(isAlive(running.pid)).toBe(true);
  });
});
