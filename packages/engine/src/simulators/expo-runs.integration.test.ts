import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { readRunConfigurations } from '../runs/run-configurations';
import { FolderBuildStore } from './build-store';
import { inspectorMetroLink, runFileSaver } from './expo-runs';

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
  },
};

const runFile = (path: string): string => join(path, '.argo', 'run.json');

it('saves a discovered command as an explicit Run Configuration in a new file', async () => {
  const path = await folder();

  await runFileSaver.save({ projectId: 'p', checkoutPath: path }, run);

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

  await runFileSaver.save({ projectId: 'p', checkoutPath: path }, run);

  const text = await readFile(runFile(path), 'utf8');

  expect(text).toContain('// the web app');
  expect(readRunConfigurations(text)).toMatchObject({
    ok: true,
    configurations: [{ name: 'web' }, { name: savedName }],
  });
});

type InspectorTarget = { description: string; title?: string };

const metroAnswering = async (targets: InspectorTarget[]): Promise<number> => {
  const server = createServer((_request, response) => {
    response.end(JSON.stringify(targets));
  });

  await new Promise<void>((listening) => {
    server.listen(0, '127.0.0.1', listening);
  });
  onTestFinished(() => void server.close());
  const address = server.address();

  return typeof address === 'object' && address ? address.port : 0;
};

it('sees the app connected once Metro lists it, on the port it was given', async () => {
  const port = await metroAnswering([
    { description: fixtureBundle, title: 'Hermes' },
  ]);

  await expect(
    inspectorMetroLink.connected({ port, bundleId: fixtureBundle }),
  ).resolves.toBe(true);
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
