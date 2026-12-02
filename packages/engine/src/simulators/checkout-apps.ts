import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { z } from 'zod';
import type { RunCheckout } from '../runs';
import type { CheckoutApp, CheckoutApps } from './simulator-ports';

// A Run whose command starts Metro, for Expo or React Native.
const metroCommand = /\b(?:expo|react-native|rnx-cli)\b.*\bstart\b|\bmetro\b/u;

// Reverse-DNS characters only, so a bundle id can never read as an option to `simctl launch`.
const bundleId = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)+$/u);

// An Expo app's iOS bundle id, from its app.json.
const AppJson = z.object({
  expo: z.object({
    ios: z.object({ bundleIdentifier: bundleId }),
  }),
});

const Manifest = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
});

async function readJson<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
): Promise<z.output<Schema> | undefined> {
  const text = await readFile(path, 'utf8').catch(() => '');

  try {
    const parsed = schema.safeParse(JSON.parse(text));

    return parsed.success ? parsed.data : undefined;
  } catch {
    // A file that is missing or is not JSON names no app.
    return undefined;
  }
}

async function bundleIdIn(folder: string): Promise<string | undefined> {
  const app = await readJson(join(folder, 'app.json'), AppJson);

  return app?.expo.ios.bundleIdentifier;
}

async function hasDevClient(folder: string): Promise<boolean> {
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  return [manifest?.dependencies, manifest?.devDependencies].some(
    (group) => group !== undefined && 'expo-dev-client' in group,
  );
}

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

const metroOf = ({ configurations }: RunStatusResult): CheckoutApp['metro'] => {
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
