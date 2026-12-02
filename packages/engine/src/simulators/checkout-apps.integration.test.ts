import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
  await write(join(path, 'package.json'), {});

  await expect(finder().find(checkout(path))).resolves.toBeUndefined();
});

it('finds an installed build in an Expo app without a development client', async () => {
  const path = await folder();

  await write(join(path, 'app.json'), {
    expo: { ios: { bundleIdentifier: 'dev.example.app' } },
  });

  await expect(finder().find(checkout(path))).resolves.toEqual({
    bundleId: 'dev.example.app',
    build: 'installed',
  });
});

it('finds an app in a monorepo and leads its development build to the Run that starts Metro', async () => {
  const path = await folder();

  await write(join(path, 'apps', 'mobile', 'app.json'), {
    expo: { ios: { bundleIdentifier: 'dev.example.mobile' } },
  });
  await write(join(path, 'apps', 'mobile', 'package.json'), {
    dependencies: { 'expo-dev-client': '*' },
  });

  await expect(
    finder([
      row('web', 'pnpm dev', 'ready'),
      row('expo', 'pnpm expo start --dev-client', 'stopped'),
    ]).find(checkout(path)),
  ).resolves.toEqual({
    bundleId: 'dev.example.mobile',
    build: 'metro',
    metro: { runName: 'expo', ready: false },
  });
});
