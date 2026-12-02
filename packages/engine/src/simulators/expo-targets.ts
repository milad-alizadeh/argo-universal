import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { z } from 'zod';
import type { RunConfigurations } from '../runs/run-configurations';
import type { PlayTarget } from './play-ports';

// A Run whose command starts Metro, for Expo or React Native.
export const metroCommand =
  /\b(?:expo|react-native|rnx-cli)\b.*\bstart\b|\bmetro\b/u;

// Reverse-DNS characters only, so a bundle id can never read as an option to `simctl launch`.
const bundleId = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)+$/u);

// An Expo app's iOS bundle id and slug, from its app.json.
const AppJson = z.object({
  expo: z.object({
    slug: z
      .string()
      .regex(/^[A-Za-z0-9._-]+$/u)
      .optional(),
    ios: z.object({ bundleIdentifier: bundleId }),
  }),
});

const Manifest = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
});

export interface ExpoApp {
  folder: string;
  bundleId: string;
  slug: string;
  devClient: boolean;
  scripts: Record<string, string>;
}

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

async function appIn(folder: string): Promise<ExpoApp | undefined> {
  const app = await readJson(join(folder, 'app.json'), AppJson);

  if (!app) return undefined;
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  return {
    folder,
    bundleId: app.expo.ios.bundleIdentifier,
    slug: app.expo.slug ?? basename(folder),
    devClient: [manifest?.dependencies, manifest?.devDependencies].some(
      (group) => group !== undefined && 'expo-dev-client' in group,
    ),
    scripts: manifest?.scripts ?? {},
  };
}

// The Checkout's root, then each app one folder below `apps`, as a monorepo keeps them.
export async function expoApps(checkoutPath: string): Promise<ExpoApp[]> {
  const apps = join(checkoutPath, 'apps');
  const inside = await readdir(apps).catch(() => []);
  const folders = [checkoutPath, ...inside.map((name) => join(apps, name))];
  const found = await Promise.all(folders.map(appIn));
  const real = await realpath(checkoutPath).catch(() => checkoutPath);

  const contained = await Promise.all(
    found.map(async (app) => {
      if (!app) return void 0;
      const path = await realpath(app.folder).catch(() => '');

      // An app folder that links out of the Checkout is not the Checkout's app.
      return path === real || path.startsWith(`${real}${sep}`)
        ? app
        : undefined;
    }),
  );

  return contained.filter((app): app is ExpoApp => app !== undefined);
}

type Row = RunStatusResult['configurations'][number];

export interface TargetSources {
  checkoutPath: string;
  apps: ExpoApp[];
  file: RunConfigurations;
  rows: Row[];
}

export type Found = { target: PlayTarget; ready: boolean };

const where = (checkoutPath: string, folder: string): string =>
  relative(checkoutPath, folder) || '.';

const targetOf = (
  app: ExpoApp,
  { checkoutPath }: Pick<TargetSources, 'checkoutPath'>,
  rest: Omit<
    PlayTarget,
    'root' | 'bundleId' | 'scheme' | 'kind' | 'detail' | 'label'
  > & { how: string },
): PlayTarget => {
  const { how, ...target } = rest;
  const folder = where(checkoutPath, app.folder);

  return {
    ...target,
    kind: 'expo',
    label: `${basename(app.folder)} · Expo`,
    detail: `${folder} · ${how}`,
    root: app.folder,
    bundleId: app.bundleId,
    scheme: `exp+${app.slug}`,
  };
};

const readyOf = (rows: Row[], name: string): boolean =>
  rows.some((row) => row.name === name && row.status === 'ready');

// A Run Configuration that serves an Expo development build: it says so in `app`, or it starts Metro from an app's folder.
function explicit({ checkoutPath, apps, file, rows }: TargetSources): Found[] {
  return file.configurations.flatMap((configuration) => {
    const root = resolve(
      checkoutPath,
      configuration.app?.root ?? configuration.cwd,
    );

    const app = apps.find(
      (candidate) =>
        candidate.devClient &&
        (candidate.folder === root ||
          (configuration.app === undefined &&
            metroCommand.test(configuration.command) &&
            apps.filter(({ devClient }) => devClient).length === 1)),
    );

    if (
      !app ||
      !(configuration.app || metroCommand.test(configuration.command))
    )
      return [];

    return [
      {
        ready: readyOf(rows, configuration.name),
        target: targetOf(
          app,
          { checkoutPath },
          {
            id: `run:${configuration.name}`,
            source: 'run-configuration',
            how: 'Run Configuration',
            run: {
              name: configuration.name,
              saved: true,
              draft: {
                command: configuration.command,
                cwd: configuration.cwd,
                env: configuration.env,
              },
            },
            buildCommand: configuration.app?.build,
          },
        ),
      },
    ];
  });
}

// The `.argo/run.json` names a command takes: unique among the Checkout's Run Configurations.
const freeName = (taken: Set<string>, wanted: string): string => {
  const names = [
    wanted,
    ...Array.from({ length: taken.size + 1 }, (_, i) => `${wanted}-${i + 2}`),
  ];

  const name = names.find((candidate) => !taken.has(candidate)) ?? wanted;

  taken.add(name);

  return name;
};

const devScript = /\bexpo\b.*\bstart\b/u;

// A project script that starts Expo, which Play runs as a Run once it is saved.
function scripts({ checkoutPath, apps, file }: TargetSources): Found[] {
  const taken = new Set(file.configurations.map(({ name }) => name));

  return apps.flatMap((app) =>
    app.devClient
      ? Object.entries(app.scripts)
          .filter(([, command]) => devScript.test(command))
          .map(([script]) => ({
            ready: false,
            target: targetOf(
              app,
              { checkoutPath },
              {
                id: `script:${where(checkoutPath, app.folder)}:${script}`,
                source: 'script',
                how: 'package.json script',
                run: {
                  name: freeName(taken, `${basename(app.folder)}-${script}`),
                  saved: false,
                  draft: {
                    command: `npm run ${script} -- --port $PORT`,
                    cwd: where(checkoutPath, app.folder),
                    env: {},
                  },
                },
              },
            ),
          }))
      : [],
  );
}

// An Expo app with a development client and nothing that says how to start it, found by looking only.
function discovered({ checkoutPath, apps, file }: TargetSources): Found[] {
  const taken = new Set(file.configurations.map(({ name }) => name));

  return apps
    .filter(({ devClient }) => devClient)
    .map((app) => ({
      ready: false,
      target: targetOf(
        app,
        { checkoutPath },
        {
          id: `found:${where(checkoutPath, app.folder)}`,
          source: 'discovered',
          how: 'found by looking, not run before',
          run: {
            name: freeName(taken, `${basename(app.folder)}-expo`),
            saved: false,
            draft: {
              command: 'npx expo start --dev-client --port $PORT',
              cwd: where(checkoutPath, app.folder),
              env: {},
            },
          },
        },
      ),
    }));
}

/*
 * The ways Play can open the Checkout's Expo development builds, from the best source that has any: an explicit Run
 * Configuration, then a project script, then read-only discovery. More than one in that source means Argo asks.
 */
export function expoTargets(sources: TargetSources): Found[] {
  for (const source of [explicit, scripts, discovered]) {
    const found = source(sources);

    if (found.length > 0) return found;
  }

  return [];
}
