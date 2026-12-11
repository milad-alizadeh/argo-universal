import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { readRunConfigurations } from '../runs/run-configurations';
import { FolderBuildStore } from './build-store';
import {
  existingExpoMetro,
  inspectorMetroLink,
  listsApp,
  runFileSaver,
} from './expo-runs';

const writeIndex = async (
  root: string,
  index: Record<string, string>,
): Promise<void> => {
  await mkdir(root, { recursive: true });
  await writeFile(join(root, 'installed.json'), JSON.stringify(index));
};

const folder = async (): Promise<string> => {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'argo-expo-runs-')));
  onTestFinished(() => rm(path, { recursive: true, force: true }));

  return path;
};

const mobileFolder = 'apps/mobile';

const fixtureBundle = 'dev.argo.fixture';

const savedName = 'mobile-expo';

const run = {
  name: savedName,
  saved: false,
  draft: {
    command: 'npx expo start --dev-client --port $PORT',
    cwd: mobileFolder,
    env: {},
  },
};

const runFile = (path: string): string => join(path, '.argo', 'run.json');

it('saves a discovered command as an explicit Run Configuration in a new file', async () => {
  const path = await folder();

  await runFileSaver.save(
    { projectId: 'p', checkoutPath: path },
    { run, kind: 'expo' },
  );

  const read = readRunConfigurations(await readFile(runFile(path), 'utf8'));

  expect(read).toMatchObject({
    ok: true,
    configurations: [
      {
        name: savedName,
        cwd: mobileFolder,
        app: { kind: 'expo', platform: 'ios' },
      },
    ],
  });
});

it('adds to an existing file and keeps its comments and other Runs', async () => {
  const path = await folder();
  await mkdir(join(path, '.argo'));
  await writeFile(
    runFile(path),
    '{\n  // the web app\n  "configurations": [{ "name": "web", "command": "pnpm dev" }]\n}\n',
  );

  await runFileSaver.save(
    { projectId: 'p', checkoutPath: path },
    { run, kind: 'expo' },
  );

  const text = await readFile(runFile(path), 'utf8');

  expect(text).toContain('// the web app');
  expect(readRunConfigurations(text)).toMatchObject({
    ok: true,
    configurations: [{ name: 'web' }, { name: savedName }],
  });
});

type InspectorTarget = {
  description: string;
  appId?: string;
  title?: string;
  deviceName?: string;
};

const metroAnswering = async (
  targets: InspectorTarget[],
  statusCode = 200,
): Promise<number> => {
  const server = createServer((_request, response) => {
    response.statusCode = statusCode;
    response.end(JSON.stringify(targets));
  });

  await new Promise<void>((listening) => {
    server.listen(0, '127.0.0.1', listening);
  });
  onTestFinished(() => void server.close());
  const address = server.address();

  return typeof address === 'object' && address ? address.port : 0;
};

it.runIf(process.platform === 'darwin')(
  'finds a local Expo listener only for its own app folder',
  async () => {
    const root = await realpath(process.cwd());

    const server = createServer((request, response) => {
      if (request.url !== '/status') {
        response.writeHead(404).end();

        return;
      }

      response.setHeader('X-React-Native-Project-Root', encodeURI(root));
      response.end('packager-status:running');
    });

    await new Promise<void>((listening) => {
      server.listen(0, '127.0.0.1', listening);
    });
    onTestFinished(() => void server.close());

    const address = server.address();

    if (!address || typeof address === 'string')
      throw new Error('Expo fixture did not get a port');

    await expect(existingExpoMetro(root)).resolves.toBe(address.port);
    await expect(
      existingExpoMetro(join(root, 'another-app')),
    ).resolves.toBeUndefined();
  },
);

it('sees the app connected once Metro lists it, on the port it was given', async () => {
  const port = await metroAnswering([
    { description: fixtureBundle, title: 'Hermes' },
  ]);

  await expect(
    inspectorMetroLink.connected({ port, bundleId: fixtureBundle }),
  ).resolves.toBe(true);
});

it('reports the wrong port without waiting for the app to connect', async () => {
  const port = await metroAnswering([], 404);

  await expect(
    inspectorMetroLink.connected({
      port,
      bundleId: fixtureBundle,
      timeoutMs: 600,
    }),
  ).rejects.toThrow(
    `Metro is not serving its inspector on port ${port} (HTTP 404).`,
  );
});

it('does not take another app on this Metro for the one Play opened', async () => {
  const port = await metroAnswering([{ description: 'dev.someone.else' }]);

  const connected = inspectorMetroLink.connected({
    port,
    bundleId: fixtureBundle,
    timeoutMs: 600,
  });

  await expect(connected).resolves.toBe(false);
});

it('reports the device prompt while Metro is ready and waiting for the app', async () => {
  const port = await metroAnswering([]);

  await expect(
    inspectorMetroLink.connected({
      port,
      bundleId: fixtureBundle,
      timeoutMs: 600,
      openPrompt: async () => 'Open in “Argo”?',
    }),
  ).rejects.toThrow(
    'Open in “Argo”? is waiting for confirmation in the Simulator.',
  );
});

it('keeps nothing it cannot find, and remembers what each device holds', async () => {
  const home = await folder();
  const store = new FolderBuildStore(home);
  const device = { udid: 'udid-one', bundleId: fixtureBundle };

  await expect(store.cached('k1')).resolves.toBeUndefined();
  await expect(store.installed(device)).resolves.toBeUndefined();

  await store.markInstalled(device, 'k1');
  await store.markInstalled({ ...device, udid: 'u2' }, 'k2');

  await expect(store.installed(device)).resolves.toBe('k1');
  await expect(store.installed({ ...device, udid: 'u2' })).resolves.toBe('k2');
});

const proName = 'iPhone 17 Pro';

const listing = (
  ...targets: { description: string; deviceName?: string }[]
): boolean =>
  listsApp(targets, { bundleId: fixtureBundle, deviceName: proName });

it('takes the app listed for this device, and falls back to the bundle id when no target names a device', () => {
  expect(listing({ description: fixtureBundle, deviceName: proName })).toBe(
    true,
  );
  expect(listing({ description: fixtureBundle })).toBe(true);
  expect(
    listing({ description: 'dev.someone.else', deviceName: proName }),
  ).toBe(false);
  expect(listing()).toBe(false);
});

it('does not take the same app on another device for the one Play opened', () => {
  expect(listing({ description: fixtureBundle, deviceName: 'iPhone 17' })).toBe(
    false,
  );
});

it('prefers the target named for the device when the app is listed on two', () => {
  expect(
    listing(
      { description: fixtureBundle, deviceName: 'iPhone 17' },
      { description: fixtureBundle, deviceName: proName },
    ),
  ).toBe(true);
});

it('asks the Metro it was given and finds the app whether or not the target names a device', async () => {
  const bare = await metroAnswering([{ description: fixtureBundle }]);

  await expect(
    inspectorMetroLink.connected({
      port: bare,
      bundleId: fixtureBundle,
      deviceName: proName,
      timeoutMs: 0,
    }),
  ).resolves.toBe(true);
});

it('stops waiting when the viewer moves on', async () => {
  const stop = new AbortController();
  const port = await metroAnswering([]);

  const waiting = inspectorMetroLink.connected({
    port,
    bundleId: fixtureBundle,
    signal: stop.signal,
  });

  setTimeout(() => stop.abort(), 200);

  await expect(waiting).resolves.toBe(false);
});

it('gives up on a Metro that never answers instead of waiting on it', async () => {
  const server = createServer(() => void 0);

  await new Promise<void>((listening) => {
    server.listen(0, '127.0.0.1', listening);
  });
  onTestFinished(() => {
    server.closeAllConnections();
  });
  onTestFinished(() => void server.close());

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const started = Date.now();

  await expect(
    inspectorMetroLink.connected({
      port,
      bundleId: fixtureBundle,
      timeoutMs: 0,
    }),
  ).resolves.toBe(false);
  expect(Date.now() - started).toBeLessThan(5_000);
});

it('never rewrites a run.json that does not parse', async () => {
  const path = await folder();
  const broken = '{ "configurations": [ { "name": "web" ';
  await mkdir(join(path, '.argo'));
  await writeFile(runFile(path), broken);

  await expect(
    runFileSaver.save(
      { projectId: 'p', checkoutPath: path },
      { run, kind: 'expo' },
    ),
  ).rejects.toThrow(/not valid/u);
  await expect(readFile(runFile(path), 'utf8')).resolves.toBe(broken);
});

it('never rewrites a run.json that has groups and no configurations list', async () => {
  const path = await folder();
  const groupsOnly = '{ "groups": { "all": { "members": [] } } }';
  await mkdir(join(path, '.argo'));
  await writeFile(runFile(path), groupsOnly);

  await expect(
    runFileSaver.save(
      { projectId: 'p', checkoutPath: path },
      { run, kind: 'expo' },
    ),
  ).rejects.toThrow(/no "configurations" list/u);
  await expect(readFile(runFile(path), 'utf8')).resolves.toBe(groupsOnly);
});

it('keeps builds private, drops the least recently used past the cap, and reads an older index', async () => {
  const home = await folder();
  const store = new FolderBuildStore(home);
  const device = { udid: 'udid-one', bundleId: fixtureBundle };
  const root = join(home, 'simulator-builds');

  await writeIndex(root, { 'udid-one|dev.argo.fixture': 'old-key' });
  await expect(store.installed(device)).resolves.toBe('old-key');
  await expect(store.holder(device)).resolves.toBeUndefined();

  await store.claim(device, { projectId: 'p', checkoutPath: '/c' });
  await expect(store.holder(device)).resolves.toEqual({
    projectId: 'p',
    checkoutPath: '/c',
  });
  await expect(store.installed(device)).resolves.toBe('old-key');
  await expect(
    store.claimedBy({ projectId: 'p', checkoutPath: '/c' }),
  ).resolves.toBe('udid-one');
  await expect(
    store.claimedBy({ projectId: 'p', checkoutPath: '/elsewhere' }),
  ).resolves.toBeUndefined();

  expect((await stat(root)).mode & 0o777).toBe(0o700);
  expect((await stat(join(root, 'installed.json'))).mode & 0o777).toBe(0o600);
  expect((await readdir(root)).filter((name) => name.endsWith('.tmp'))).toEqual(
    [],
  );
});

it('finds the app in the shape Metro really lists it: the bundle id in appId, the device by name, a generic description', async () => {
  const port = await metroAnswering([
    {
      description: 'React Native Bridgeless [C++ connection]',
      title: `${fixtureBundle} (Argo 2625 QA)`,
      appId: fixtureBundle,
      deviceName: 'Argo 2625 QA',
    },
  ]);

  const expected = new Map([
    ['Argo 2625 QA', true],
    ['Renamed device', false],
    [undefined, true],
  ]);

  for (const [deviceName, connected] of expected)
    await expect(
      inspectorMetroLink.connected({
        port,
        bundleId: fixtureBundle,
        deviceName,
        timeoutMs: 0,
      }),
    ).resolves.toBe(connected);
});

it('saves a bare React Native command with the toolchain that builds it', async () => {
  const path = await folder();

  await runFileSaver.save(
    { projectId: 'p', checkoutPath: path },
    { run, kind: 'react-native' },
  );

  expect(
    readRunConfigurations(await readFile(runFile(path), 'utf8')),
  ).toMatchObject({
    ok: true,
    configurations: [{ app: { kind: 'react-native', platform: 'ios' } }],
  });
});
