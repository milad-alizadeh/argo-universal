import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import type { RunCheckout } from '../runs';
import type { CheckoutApp, CheckoutApps } from './simulator-ports';

// A Run whose command starts Metro, for Expo or React Native.
const metroCommand = /\b(?:expo|react-native|rnx-cli)\b.*\bstart\b|\bmetro\b/u;

const jsonIn = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8').catch(() => 'null'));

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? { ...value } : {};

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined;

// An Expo app's iOS bundle id, from its app.json.
const bundleIdIn = async (folder: string): Promise<string | undefined> => {
  const expo = record(record(await jsonIn(join(folder, 'app.json')))['expo']);

  return text(record(expo['ios'])['bundleIdentifier']);
};

const hasDevClient = async (folder: string): Promise<boolean> => {
  const manifest = record(await jsonIn(join(folder, 'package.json')));

  return ['dependencies', 'devDependencies'].some(
    (key) => 'expo-dev-client' in record(manifest[key]),
  );
};

// The Checkout's root, then each app one folder below `apps`, as a monorepo keeps them.
async function appFolders(checkoutPath: string): Promise<string[]> {
  const apps = join(checkoutPath, 'apps');
  const inside = await readdir(apps).catch(() => []);

  return [checkoutPath, ...inside.map((name) => join(apps, name))];
}

async function firstApp(
  checkoutPath: string,
): Promise<{ folder: string; bundleId: string } | undefined> {
  for (const folder of await appFolders(checkoutPath)) {
    const bundleId = await bundleIdIn(folder);

    if (bundleId) return { folder, bundleId };
  }

  return undefined;
}

const metroOf = (
  { configurations }: RunStatusResult,
): CheckoutApp['metro'] => {
  const row = configurations.find(({ command }) => metroCommand.test(command));

  return row ? { runName: row.name, ready: row.status === 'ready' } : undefined;
};

interface RunsView {
  view: { status: (checkout: RunCheckout) => Promise<RunStatusResult> };
}

/*
 * The app a Checkout can open in a Simulator, found read-only: an Expo app's bundle id in its app.json. A development build
 * leads to the Run that starts Metro; any other is an installed standalone build. Bare React Native is Play's to discover.
 */
export class CheckoutAppFinder implements CheckoutApps {
  public constructor(private readonly runs: RunsView) {}

  public async find(checkout: RunCheckout): Promise<CheckoutApp | undefined> {
    const app = await firstApp(checkout.checkoutPath);

    if (!app) return undefined;

    if (!(await hasDevClient(app.folder)))
      return { bundleId: app.bundleId, build: 'installed' };

    return {
      bundleId: app.bundleId,
      build: 'metro',
      metro: metroOf(await this.runs.view.status(checkout)),
    };
  }
}
