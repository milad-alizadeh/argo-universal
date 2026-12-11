import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import type { RunCheckout } from '../runs';
import { CheckoutAppFinder } from './checkout-apps';

const startDevClient = 'expo start --dev-client';

// The two files the finder reads.
type Document = {
  expo?: { ios: { bundleIdentifier: string } };
  dependencies?: Record<string, string>;
};

const appFile = 'app.json';

const manifestFile = 'package.json';

type Row = RunStatusResult['configurations'][number];

const folder = async (): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'argo-apps-'));
  onTestFinished(() => rm(path, { recursive: true, force: true }));

  return path;
};

const write = async (path: string, value: Document): Promise<void> => {
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, JSON.stringify(value));
};

const row = (name: string, command: string, status: Row['status']): Row => ({
  name,
  command,
  status,
  port: null,
  url: null,
  exitCode: null,
  startedAt: null,
});

// An Expo development app in `apps/<name>`, with the scripts its package.json has.
const mobileApp = async (
  path: string,
  scripts?: Record<string, string>,
  name = 'mobile',
): Promise<void> => {
  await write(join(path, 'apps', name, appFile), {
    expo: { ios: { bundleIdentifier: `dev.example.${name}` } },
  });
  await writeFile(
    join(path, 'apps', name, manifestFile),
    JSON.stringify({ dependencies: { 'expo-dev-client': '*' }, scripts }),
  );
};

type RunEntry = {
  name: string;
  command: string;
  cwd?: string;
  app?: { kind: 'expo' | typeof reactNative; root?: string; build?: string };
};

const mobileFolder = 'apps/mobile';

const reactNative = 'react-native';

const mobileBundle = 'dev.example.mobile';

const serve = 'node serve.js';

const buildScript = 'pnpm build:ios';

const mobileLabel = 'mobile · Expo';

const runFile = async (
  path: string,
  configurations: RunEntry[],
): Promise<void> => {
  await mkdir(join(path, '.argo'), { recursive: true });
  await writeFile(
    join(path, '.argo', 'run.json'),
    JSON.stringify({ configurations }),
  );
};

const finder = (configurations: Row[] = []): CheckoutAppFinder =>
  new CheckoutAppFinder({
    view: { status: async () => ({ configurations }) },
  });

const checkout = (checkoutPath: string): RunCheckout => ({
  projectId: 'project',
  checkoutPath,
});

it('finds no app where nothing names an iOS bundle id', async () => {
  const path = await folder();
  await write(join(path, manifestFile), {});

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

it('finds an installed build in an Expo app without a development client', async () => {
  const path = await folder();

  await write(join(path, appFile), {
    expo: { ios: { bundleIdentifier: 'dev.example.app' } },
  });

  await expect(finder().find(checkout(path))).resolves.toEqual({
    bundleId: 'dev.example.app',
    build: 'installed',
  });
});

it('finds an app in a monorepo and leads its development build to the Run that starts Metro', async () => {
  const path = await folder();

  await mobileApp(path);
  await runFile(path, [
    { name: 'web', command: 'pnpm dev' },
    {
      name: 'expo',
      command: 'pnpm expo start --dev-client',
      cwd: mobileFolder,
    },
  ]);

  await expect(
    finder([
      row('web', 'pnpm dev', 'ready'),
      row('expo', 'pnpm expo start --dev-client', 'stopped'),
    ]).find(checkout(path)),
  ).resolves.toMatchObject({
    bundleId: mobileBundle,
    build: 'metro',
    metro: { runName: 'expo', ready: false },
    targets: [
      {
        ready: false,
        target: {
          source: 'run-configuration',
          label: 'expo · mobile · Expo',
          detail: 'apps/mobile · pnpm expo start --dev-client',
          scheme: 'exp+mobile',
          run: { name: 'expo', saved: true },
        },
      },
    ],
  });
});

it('uses the Checkout Expo Run when its workspace command wraps Metro', async () => {
  const path = await folder();

  await mobileApp(
    path,
    { ios: 'expo run:ios', start: startDevClient },
    'universal-app',
  );

  const configuration = await readFile(
    new URL('../../../../.argo/run.json', import.meta.url),
  );

  await mkdir(join(path, '.argo'));
  await writeFile(join(path, '.argo', 'run.json'), configuration);

  const app = await finder([
    row('expo', 'pnpm --filter @repo/universal-app dev', 'ready'),
  ]).find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.id)).toEqual(['run:expo']);
  expect(app?.metro).toEqual({ runName: 'expo', ready: true });
});

it('prefers an explicit Run Configuration with an app block over a script and discovery', async () => {
  const path = await folder();

  await mobileApp(path, { ios: startDevClient });
  await runFile(path, [
    {
      name: 'metro',
      command: serve,
      cwd: mobileFolder,
      app: { kind: 'expo', build: buildScript },
    },
  ]);

  const app = await finder([row('metro', serve, 'ready')]).find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.id)).toEqual(['run:metro']);
  expect(app?.targets?.[0]).toMatchObject({
    ready: true,
    target: { buildCommand: buildScript },
  });
});

it('offers a project script before looking, and a looked-for command last, each unsaved', async () => {
  const withScript = await folder();
  await mobileApp(withScript, { ios: startDevClient });

  const bare = await folder();
  await mobileApp(bare);

  const scripted = await finder().find(checkout(withScript));
  const found = await finder().find(checkout(bare));

  expect(scripted?.targets).toMatchObject([
    {
      target: {
        source: 'script',
        detail: 'apps/mobile · expo start --dev-client',
        run: { saved: false, draft: { cwd: mobileFolder } },
      },
    },
  ]);
  expect(found?.targets).toMatchObject([
    {
      target: {
        source: 'discovered',
        run: {
          saved: false,
          draft: { command: 'npx expo start --dev-client --port $PORT' },
        },
      },
    },
  ]);
  // Nothing saved means no Run leads the toggle.
  expect(found?.metro).toBeUndefined();
});

it('offers distinct iOS Simulator scripts with the iOS build first', async () => {
  const path = await folder();

  await mobileApp(path, {
    dev: startDevClient,
    start: startDevClient,
    web: 'expo start --web',
    android: 'expo start --android',
    auto: 'expo start --ios',
    help: 'echo "expo start"',
    export: 'expo export --output-dir start',
    device: 'expo run:ios --device "My iPhone"',
    'build:simulator': 'pnpm exec expo run:ios',
  });

  const app = await finder().find(checkout(path));

  expect(
    app?.targets?.map(({ target }) => [target.label, target.detail]),
  ).toEqual([
    ['build:simulator · mobile · Expo', 'apps/mobile · pnpm exec expo run:ios'],
    ['start · mobile · Expo', 'apps/mobile · expo start --dev-client'],
  ]);
});

it('lists every app found in the same source, so Argo asks rather than guesses', async () => {
  const path = await folder();

  await mobileApp(path);
  await mobileApp(path, undefined, 'shop');

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.label)).toEqual([
    mobileLabel,
    'shop · Expo',
  ]);
});

it('finds no app, and does not throw, for files that are not JSON', async () => {
  const path = await folder();

  await writeFile(join(path, appFile), '{ "expo": ');
  await writeFile(join(path, manifestFile), 'not json');

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

it('finds no app for a bundle id that could read as an option', async () => {
  const path = await folder();

  await write(join(path, appFile), {
    expo: { ios: { bundleIdentifier: '--erase-all.x' } },
  });

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

it('finds no Run Configuration, and does not throw, for a run.json that is not JSON', async () => {
  const path = await folder();

  await mobileApp(path);
  await mkdir(join(path, '.argo'), { recursive: true });
  await writeFile(join(path, '.argo', 'run.json'), '{ "configurations": [');

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.source)).toEqual([
    'discovered',
  ]);
});

it('leaves out an app folder that links out of the Checkout', async () => {
  const path = await folder();
  const outside = await folder();

  await mobileApp(outside);
  await mkdir(join(path, 'apps'), { recursive: true });
  await symlink(join(outside, 'apps', 'mobile'), join(path, 'apps', 'mobile'));

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

// An Xcode project file as the community template writes it.
const xcodeProject = (product: string, bundle: string): string =>
  [
    '\t\tAAAA /* Debug */ = {',
    '\t\t\tisa = XCBuildConfiguration;',
    '\t\t\tbuildSettings = {',
    `\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = "${bundle}";`,
    `\t\t\t\tPRODUCT_NAME = ${product};`,
    '\t\t\t};',
    '\t\t\tname = Debug;',
    '\t\t};',
  ].join('\n');

// A bare React Native app in `where`: react-native in its package.json and an Xcode project in its ios folder.
const bareApp = async (
  path: string,
  where = '.',
  {
    scripts,
    product = 'Shop',
  }: { scripts?: Record<string, string>; product?: string } = {},
): Promise<void> => {
  const root = join(path, where);
  const project = join(root, 'ios', `${product}.xcodeproj`);

  await mkdir(project, { recursive: true });
  await writeFile(
    join(project, 'project.pbxproj'),
    xcodeProject(product, `dev.example.${product.toLowerCase()}`),
  );
  await writeFile(
    join(root, manifestFile),
    JSON.stringify({ dependencies: { 'react-native': '0.88.1' }, scripts }),
  );
};

it('discovers a bare React Native app by its Xcode project, saving nothing', async () => {
  const path = await folder();

  await bareApp(path);

  const app = await finder().find(checkout(path));

  expect(app).toMatchObject({
    bundleId: 'dev.example.shop',
    build: 'metro',
    targets: [
      {
        ready: false,
        target: {
          kind: reactNative,
          source: 'discovered',
          label: `${basename(path)} · React Native`,
          bundleId: 'dev.example.shop',
          run: {
            saved: false,
            draft: {
              command: 'npx --no-install react-native start --port $PORT',
              cwd: '.',
            },
          },
        },
      },
    ],
  });
  expect(app?.metro).toBeUndefined();
});

it('finds the app in a monorepo’s workspace folders, whatever they are called', async () => {
  const path = await folder();

  await writeFile(
    join(path, manifestFile),
    JSON.stringify({ workspaces: ['clients/*', 'packages/ui'] }),
  );
  await bareApp(path, 'clients/phone', { product: 'Phone' });
  // Not a workspace, so not looked at.
  await bareApp(path, 'elsewhere/other', { product: 'Other' });

  const app = await finder().find(checkout(path));

  expect(app?.targets).toMatchObject([
    {
      target: {
        bundleId: 'dev.example.phone',
        detail:
          'clients/phone · npx --no-install react-native start --port $PORT',
        run: { draft: { cwd: 'clients/phone' } },
      },
    },
  ]);
});

it('reads the workspaces of a pnpm workspace file', async () => {
  const path = await folder();

  await writeFile(
    join(path, 'pnpm-workspace.yaml'),
    'packages:\n  - \'mobile/*\'\n  - "!mobile/skip"\n',
  );
  await bareApp(path, 'mobile/app', { product: 'Mobile' });

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.bundleId)).toEqual([
    mobileBundle,
  ]);
});

it('does not take a package that has react-native but no iOS project, or an iOS project but no react-native', async () => {
  const path = await folder();

  await mkdir(join(path, 'apps', 'lib'), { recursive: true });
  await writeFile(
    join(path, 'apps', 'lib', manifestFile),
    JSON.stringify({ dependencies: { 'react-native': '*' } }),
  );
  await bareApp(path, 'apps/native');
  await writeFile(join(path, 'apps', 'native', manifestFile), '{}');

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

it('offers a react-native start script before looking, and an explicit Run Configuration before both', async () => {
  const path = await folder();

  await bareApp(path, mobileFolder, {
    scripts: { start: 'react-native start', web: 'vite' },
  });

  const scripted = await finder().find(checkout(path));

  expect(scripted?.targets).toMatchObject([
    {
      target: {
        kind: reactNative,
        source: 'script',
        run: {
          name: 'mobile-start',
          saved: false,
          draft: {
            command: 'npm run start -- --port $PORT',
            cwd: mobileFolder,
          },
        },
      },
    },
  ]);

  await runFile(path, [
    {
      name: 'metro',
      command: serve,
      cwd: mobileFolder,
      app: { kind: reactNative, build: 'pnpm ios:build' },
    },
  ]);

  const explicit = await finder([row('metro', serve, 'ready')]).find(
    checkout(path),
  );

  expect(explicit?.targets).toMatchObject([
    {
      ready: true,
      target: {
        kind: reactNative,
        source: 'run-configuration',
        buildCommand: 'pnpm ios:build',
        run: { name: 'metro', saved: true },
      },
    },
  ]);
  expect(explicit?.metro).toEqual({ runName: 'metro', ready: true });
});

it('takes an app root named by the Run Configuration, apart from where the Run starts', async () => {
  const path = await folder();

  await bareApp(path, mobileFolder);
  await runFile(path, [
    {
      name: 'metro',
      command: 'pnpm metro',
      cwd: '.',
      app: { kind: reactNative, root: mobileFolder },
    },
  ]);

  const app = await finder().find(checkout(path));

  expect(app?.targets).toMatchObject([
    { target: { root: join(path, mobileFolder), run: { name: 'metro' } } },
  ]);
});

it('never opens an Expo app for a Run whose app says react-native', async () => {
  const path = await folder();

  await mobileApp(path);
  await runFile(path, [
    {
      name: 'metro',
      command: 'pnpm metro',
      cwd: mobileFolder,
      app: { kind: reactNative },
    },
  ]);

  const app = await finder().find(checkout(path));

  // The explicit Run matches no React Native app, so Play falls to what it can find: the Expo app.
  expect(app?.targets?.map(({ target }) => target.kind)).toEqual(['expo']);
});

it('asks when an Expo app and a bare React Native app are both found', async () => {
  const path = await folder();

  await mobileApp(path);
  await bareApp(path, 'apps/native');

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.kind).sort()).toEqual([
    'expo',
    reactNative,
  ]);
});

it('keeps an Expo app that has generated an ios folder an Expo app, once', async () => {
  const path = await folder();

  await mobileApp(path);
  await writeFile(
    join(path, 'apps', 'mobile', manifestFile),
    JSON.stringify({
      dependencies: { 'expo-dev-client': '*', 'react-native': '*' },
    }),
  );
  await mkdir(join(path, 'apps', 'mobile', 'ios', 'Mobile.xcodeproj'), {
    recursive: true,
  });
  await writeFile(
    join(path, 'apps', 'mobile', 'ios', 'Mobile.xcodeproj', 'project.pbxproj'),
    xcodeProject('Mobile', mobileBundle),
  );

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.kind)).toEqual(['expo']);
});

it('leaves out a React Native app folder that links out of the Checkout', async () => {
  const path = await folder();
  const outside = await folder();

  await bareApp(outside, mobileFolder);
  await mkdir(join(path, 'apps'), { recursive: true });
  await symlink(join(outside, 'apps', 'mobile'), join(path, 'apps', 'mobile'));

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});
