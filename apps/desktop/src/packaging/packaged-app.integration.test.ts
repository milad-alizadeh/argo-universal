import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { productName } from '@repo/contracts/product-identity';
import { readServerAddress } from '@repo/engine/server-runtime';
import { pollUntil, stopProcess } from '@repo/process';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { bundleDisplayName } from './bundle-identity';
import { builtBundlePath } from './bundle-paths';

/*
 * The packaged Argo.app, launched the way a person launches it from /Applications: no dev server, no Metro and no
 * repository paths on the command line. It gets its own app data and Server home, so the run neither takes the
 * owner's single-instance lock nor touches their Sessions.
 */

const supervisorGraceMs = 35_000;

// A GUI app does not have to answer SIGTERM, so the stop ladder kills its group after this.
const quitGraceMs = 10_000;

// The origin the window loads the web export from, with no dev server behind it.
const exportOrigin = 'app://app';

/*
 * The page the export's index.html draws. Its title tells a drawn App from the `app://` handler's own 404 page,
 * which answers at the same address when the bundle carries no export.
 */
const exportTitle = productName;

const freePort = (): Promise<number> =>
  new Promise((resolve, reject): void => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', (): void => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close((): void => resolve(port));
    });
  });

const Targets = z.array(z.object({ url: z.string(), title: z.string() }));

type Target = z.infer<typeof Targets>[number];

// The pages Electron has open, which Chrome DevTools lists over the app's debugging port.
async function openPages(debugPort: number): Promise<Target[]> {
  try {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);

    return Targets.parse(await response.json());
  } catch {
    return [];
  }
}

const loadedPage =
  (debugPort: number) => async (): Promise<Target | undefined> =>
    (await openPages(debugPort)).find(
      (target): boolean =>
        target.url.startsWith(exportOrigin) && target.title === exportTitle,
    );

interface Launch {
  app: ChildProcess;
  home: string;
  debugPort: number;
  serverPort: number;
}

async function launchBundle(directory: string): Promise<Launch> {
  const appPath = builtBundlePath();

  expect(
    existsSync(appPath),
    `No bundle at ${appPath}; run \`pnpm package:mac\``,
  ).toBe(true);

  const home = path.join(directory, 'server-home');
  const [debugPort, serverPort] = await Promise.all([freePort(), freePort()]);

  const app = spawn(
    path.join(appPath, 'Contents/MacOS', bundleDisplayName),
    [`--remote-debugging-port=${debugPort}`],
    {
      env: {
        ...process.env,
        ARGO_HOME: home,
        ARGO_USER_DATA_DIRECTORY: path.join(directory, 'user-data'),
        ARGO_BACKGROUND: '1',
        ARGO_SERVER_PORT: String(serverPort),
      },
      stdio: 'ignore',
      // Its own process group, so stopping it ends the Supervisor it started too.
      detached: true,
    },
  );

  return { app, home, debugPort, serverPort };
}

// Leaves no Server behind, whether the app stopped its own or died before it could.
async function quitBundle({ app, home }: Launch): Promise<void> {
  if (app.pid !== undefined) await stopProcess(app.pid, quitGraceMs);

  const leftover = readServerAddress(home);

  if (leftover) await stopProcess(leftover.pid, supervisorGraceMs);
}

it.skipIf(process.platform !== 'darwin')(
  'reaches its Server and loads the web export when launched on its own',
  async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'argo-packaged-'));
    const launch = await launchBundle(directory);

    try {
      const address = await pollUntil(
        (): NonNullable<ReturnType<typeof readServerAddress>> | undefined =>
          readServerAddress(launch.home) ?? undefined,
        'The packaged app published no Server address',
      );

      expect(address.port).toBe(launch.serverPort);
      await expect(
        pollUntil(
          loadedPage(launch.debugPort),
          'The window drew no page from the web export',
        ),
      ).resolves.toMatchObject({ url: `${exportOrigin}/`, title: exportTitle });
    } finally {
      await quitBundle(launch);
      rmSync(directory, { recursive: true, force: true });
    }
  },
  120_000,
);
