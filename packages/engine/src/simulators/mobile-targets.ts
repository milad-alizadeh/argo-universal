import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import { z } from 'zod';
import type { RunConfigurations } from '../runs/run-configurations';
import { bundleIdFromProject, bundleIdPattern } from './ios-bundle-id';
import type { PlayTarget } from './play-ports';
import { appFolders } from './workspace-folders';

// A Run whose command starts Metro, for Expo or React Native.
const metroCommand = /\b(?:expo|react-native|rnx-cli)\b.*\bstart\b|\bmetro\b/u;

const reactNative = 'react-native';

const bundleId = z.string().regex(bundleIdPattern);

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

export interface MobileApp {
  kind: 'expo' | typeof reactNative;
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

async function expoAppIn(folder: string): Promise<MobileApp | undefined> {
  const app = await readJson(join(folder, 'app.json'), AppJson);

  if (!app) return undefined;
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  return {
    kind: 'expo',
    folder,
    bundleId: app.expo.ios.bundleIdentifier,
    slug: app.expo.slug ?? basename(folder),
    devClient: [manifest?.dependencies, manifest?.devDependencies].some(
      (group) => group !== undefined && 'expo-dev-client' in group,
    ),
    scripts: manifest?.scripts ?? {},
  };
}

// A bare React Native app: react-native in its package.json and an Xcode project that names a bundle id.
async function reactNativeAppIn(
  folder: string,
): Promise<MobileApp | undefined> {
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  if (
    !manifest ||
    ![manifest.dependencies, manifest.devDependencies].some(
      (group) => group !== undefined && reactNative in group,
    )
  )
    return undefined;

  const inside = await readdir(join(folder, 'ios')).catch(() => []);

  for (const entry of inside
    .filter((name) => name.endsWith('.xcodeproj') && name !== 'Pods.xcodeproj')
    .sort()) {
    const text = await readFile(
      join(folder, 'ios', entry, 'project.pbxproj'),
      'utf8',
    ).catch(() => '');

    const id = bundleIdFromProject(text, entry.replace(/\.xcodeproj$/u, ''));

    if (id !== undefined)
      return {
        kind: reactNative,
        folder,
        bundleId: id,
        slug: basename(folder),
        devClient: true,
        scripts: manifest.scripts ?? {},
      };
  }

  return undefined;
}

// An Expo app first, since an Expo app that has made its ios folder is still run through Expo.
const appIn = async (folder: string): Promise<MobileApp | undefined> =>
  (await expoAppIn(folder)) ?? reactNativeAppIn(folder);

// The apps in the folders a Checkout keeps them: its root, `apps`, and its workspaces.
export async function mobileApps(checkoutPath: string): Promise<MobileApp[]> {
  const folders = await appFolders(checkoutPath);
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

  return contained.filter((app): app is MobileApp => app !== undefined);
}

type Row = RunStatusResult['configurations'][number];

export interface TargetSources {
  checkoutPath: string;
  apps: MobileApp[];
  file: RunConfigurations;
  rows: Row[];
}

export type Found = { target: PlayTarget; ready: boolean };

const where = (checkoutPath: string, folder: string): string =>
  relative(checkoutPath, folder) || '.';

const targetOf = (
  app: MobileApp,
  { checkoutPath }: Pick<TargetSources, 'checkoutPath'>,
  rest: Omit<
    PlayTarget,
    'root' | 'bundleId' | 'scheme' | 'kind' | 'detail' | 'label'
  > & { how: string; name?: string },
): PlayTarget => {
  const { how, name, ...target } = rest;
  const folder = where(checkoutPath, app.folder);

  const built: PlayTarget = {
    ...target,
    kind: app.kind,
    label: `${name ? `${name} · ` : ''}${basename(app.folder)} · ${app.kind === 'expo' ? 'Expo' : 'React Native'}`,
    detail: `${folder} · ${how}`,
    root: app.folder,
    bundleId: app.bundleId,
  };

  // Only an Expo development client opens from a URL; a bare app is told its Metro when it launches.
  if (app.kind === 'expo') built.scheme = `exp+${app.slug}`;

  return built;
};

const readyOf = (rows: Row[], name: string): boolean =>
  rows.some((row) => row.name === name && row.status === 'ready');

// The toolchain a Metro command names, when it names one.
const commandKind = (command: string): MobileApp['kind'] | undefined => {
  if (/\bexpo\b/u.test(command)) return 'expo';

  return /\b(?:react-native|rnx-cli)\b/u.test(command)
    ? reactNative
    : undefined;
};

// A Run Configuration that serves a development build: it says so in `app`, or it starts Metro from an app's folder.
function explicit({ checkoutPath, apps, file, rows }: TargetSources): Found[] {
  return file.configurations.flatMap((configuration) => {
    if (!configuration.app && otherPlatform.test(configuration.command))
      return [];
    const root = resolve(
      checkoutPath,
      configuration.app?.root ?? configuration.cwd,
    );

    // The block says which toolchain builds the app; without one, the command may.
    const kind = configuration.app?.kind ?? commandKind(configuration.command);

    const ofKind = apps.filter(
      (candidate) =>
        candidate.devClient && (kind === undefined || candidate.kind === kind),
    );

    const app = ofKind.find(
      (candidate) =>
        candidate.folder === root ||
        (configuration.app === undefined &&
          metroCommand.test(configuration.command) &&
          ofKind.length === 1),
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
            name: configuration.name,
            how: configuration.command,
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

const devScripts: Record<MobileApp['kind'], RegExp> = {
  expo: /\bexpo\b.*\bstart\b/u,
  [reactNative]: /\b(?:react-native|rnx-cli)\b.*\bstart\b/u,
};

const otherPlatform =
  /(?:^|\s)--(?:android|web)(?=\s|=|$)|\b(?:run:android|run-android)\b/u;

const expoIosBuild = /^(?:npx\s+)?expo\s+run:ios(?:\s|$)/u;

const scriptRank = (script: string): number =>
  script === 'ios' ? 0 : script === 'start' ? 1 : 2;

// A build script installs on the selected Simulator. Its Run serves Metro separately.
function appScripts(
  app: MobileApp,
  checkoutPath: string,
  taken: Set<string>,
): Found[] {
  const seen = new Set<string>();
  const cwd = where(checkoutPath, app.folder);
  const entries = Object.entries(app.scripts).sort(
    ([left], [right]) => scriptRank(left) - scriptRank(right),
  );

  return entries.flatMap(([script, command]) => {
    const build = app.kind === 'expo' && expoIosBuild.test(command);

    if (
      !/^[\w][\w.:-]*$/u.test(script) ||
      /^(?:android|web)(?:$|[:-])/u.test(script) ||
      otherPlatform.test(command) ||
      (!build && !devScripts[app.kind].test(command)) ||
      seen.has(command)
    )
      return [];

    seen.add(command);
    const invoke = `npm run ${script} --`;

    return [
      {
        ready: false,
        target: targetOf(
          app,
          { checkoutPath },
          {
            id: `script:${cwd}:${script}`,
            source: 'script',
            name: script,
            how: command,
            buildCommand: build
              ? `${invoke} --no-bundler --device "$ARGO_DEVICE_UDID"`
              : undefined,
            run: {
              name: freeName(taken, `${basename(app.folder)}-${script}`),
              saved: false,
              draft: {
                command: build
                  ? discoveredCommands[app.kind]
                  : `${invoke} --port $PORT`,
                cwd,
                env: {},
              },
            },
          },
        ),
      },
    ];
  });
}

function scripts({ checkoutPath, apps, file }: TargetSources): Found[] {
  const taken = new Set(file.configurations.map(({ name }) => name));

  return apps
    .filter(({ devClient }) => devClient)
    .flatMap((app) => appScripts(app, checkoutPath, taken))
    .sort(
      ({ target: left }, { target: right }) =>
        Number(right.id.endsWith(':ios')) - Number(left.id.endsWith(':ios')),
    );
}

const discoveredCommands: Record<MobileApp['kind'], string> = {
  expo: 'npx expo start --dev-client --port $PORT',
  // Never fetches a package: a project without react-native installed has nothing to start.
  [reactNative]: 'npx --no-install react-native start --port $PORT',
};

// An app with a development client and nothing that says how to start it, found by looking only.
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
          how: discoveredCommands[app.kind],
          run: {
            name: freeName(
              taken,
              `${basename(app.folder)}-${app.kind === 'expo' ? 'expo' : 'metro'}`,
            ),
            saved: false,
            draft: {
              command: discoveredCommands[app.kind],
              cwd: where(checkoutPath, app.folder),
              env: {},
            },
          },
        },
      ),
    }));
}

/*
 * The ways Play can open the Checkout's development builds (Expo or bare React Native) from the best source that has any: an explicit Run
 * Configuration, then a project script, then read-only discovery. More than one in that source means Argo asks.
 */
export function mobileTargets(sources: TargetSources): Found[] {
  for (const source of [explicit, scripts, discovered]) {
    const found = source(sources);

    if (found.length > 0) return found;
  }

  return [];
}
