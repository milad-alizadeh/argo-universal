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

  it('is Argo, for macOS 15 and later, opening argo:// links and saying why it listens', () => {
    expect(infoPlist(appBundle)).toMatchObject({
      CFBundleName: 'Argo',
      CFBundleDisplayName: 'Argo',
      LSMinimumSystemVersion: '15.0',
      NSMicrophoneUsageDescription:
        'Argo listens through the microphone while you talk in a Conversation.',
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

// The Supervisors the App itself tried to start, including one that lost the lock and exited.
const supervisorStarts = (sandbox: Sandbox): string[] =>
  sandbox.nodeRuns().filter((run) => run.endsWith('argo.mjs server'));

// A second launch carries a Screen link to the running App.
async function opensScreenLinks(sandbox: Sandbox, page: Page): Promise<void> {
  const link = await sessionsLink(sandbox);
  await launchAgain(sandbox, link.replace(/sessions$/, 'settings'));
  await page.waitForURL(/\/settings/);

  expect(page.url()).toMatch(/^app:\/\/app\/settings/);
}

// Quits whether or not the window loads, so no App is left to start another Supervisor.
async function openAndQuit(sandbox: Sandbox): Promise<void> {
  const app = await launchApp(sandbox);

  try {
    await loadsWebExport(app);
  } finally {
    await app.quit();
  }
}

describe('a launch with the PATH the Dock gives', () => {
  let sandbox: Sandbox;
  let app: RunningApp | undefined;

  const quitApp = async (): Promise<void> => {
    await app?.quit();
    app = undefined;
  };

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await quitApp();
    const left = readServerAddress(sandbox.home);

    if (left) await stopProcess(left.pid, supervisorStopGraceMs);
    sandbox.remove();
  });

  it('starts the Server it carries, loads the web export, and opens Screen links', async () => {
    app = await launchApp(sandbox);
    const server = await publishedServer(sandbox);

    expect(commandOf(server.pid)).toContain(path.join(resources, 'runtime'));

    const page = await loadsWebExport(app);

    // The app data folder follows this name, which the development App shares.
    expect(await page.evaluate(() => navigator.userAgent)).toContain(
      'ArgoUniversal/',
    );

    await opensScreenLinks(sandbox, page);

    await quitApp();

    // It started that Supervisor, so quitting stops it.
    await expect
      .poll(() => isAlive(server.pid), { timeout: supervisorStopGraceMs })
      .toBe(false);
    expect(supervisorStarts(sandbox)).toHaveLength(1);
  });

  it('adopts a Supervisor that already runs, and leaves it running', async () => {
    const supervisor = startService(
      supervisorCommand(path.join(resources, 'cli'), onlyEnvironment(sandbox)),
    );

    try {
      const running = await publishedServer(sandbox);

      await openAndQuit(sandbox);

      expect(readServerAddress(sandbox.home)).toEqual(running);
      expect(isAlive(running.pid)).toBe(true);
      expect(supervisorStarts(sandbox)).toEqual([]);
    } finally {
      await supervisor.stop(supervisorStopGraceMs);
    }
  });
});
