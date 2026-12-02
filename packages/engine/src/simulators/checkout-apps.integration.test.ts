import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { expect, it, onTestFinished } from 'vitest';
import type { RunCheckout } from '../runs';
import { CheckoutAppFinder } from './checkout-apps';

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
  app?: { kind: 'expo'; build?: string };
};

const mobileFolder = 'apps/mobile';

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
    bundleId: 'dev.example.mobile',
    build: 'metro',
    metro: { runName: 'expo', ready: false },
    targets: [
      {
        ready: false,
        target: {
          source: 'run-configuration',
          label: 'mobile · Expo',
          detail: 'apps/mobile · Run Configuration',
          scheme: 'exp+mobile',
          run: { name: 'expo', saved: true },
        },
      },
    ],
  });
});

it('prefers an explicit Run Configuration with an app block over a script and discovery', async () => {
  const path = await folder();

  await mobileApp(path, { ios: 'expo start --dev-client' });
  await runFile(path, [
    {
      name: 'metro',
      command: 'node serve.js',
      cwd: mobileFolder,
      app: { kind: 'expo', build: 'pnpm build:ios' },
    },
  ]);

  const app = await finder([row('metro', 'node serve.js', 'ready')]).find(
    checkout(path),
  );

  expect(app?.targets?.map(({ target }) => target.id)).toEqual(['run:metro']);
  expect(app?.targets?.[0]).toMatchObject({
    ready: true,
    target: { buildCommand: 'pnpm build:ios' },
  });
});

it('offers a project script before looking, and a looked-for command last, each unsaved', async () => {
  const withScript = await folder();
  await mobileApp(withScript, { ios: 'expo start --dev-client' });

  const bare = await folder();
  await mobileApp(bare);

  const scripted = await finder().find(checkout(withScript));
  const found = await finder().find(checkout(bare));

  expect(scripted?.targets).toMatchObject([
    {
      target: {
        source: 'script',
        detail: 'apps/mobile · package.json script',
        run: { saved: false, draft: { cwd: 'apps/mobile' } },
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

it('lists every app found in the same source, so Argo asks rather than guesses', async () => {
  const path = await folder();

  await mobileApp(path);
  await mobileApp(path, undefined, 'shop');

  const app = await finder().find(checkout(path));

  expect(app?.targets?.map(({ target }) => target.label)).toEqual([
    'mobile · Expo',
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
