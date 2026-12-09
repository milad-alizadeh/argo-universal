import { basename, relative, resolve } from 'node:path';
import type { RunStatusResult } from '@repo/contracts';
import type { RunConfigurations } from '../runs/run-configurations';
import { flutter, reactNative, type MobileApp } from './mobile-apps';
import type { PlayTarget } from './play-ports';

const cliPrefix = String.raw`(?:\w+=\S+\s+)*(?:(?:npx(?:\s+--no-install)?|pnpm(?:\s+exec)?|npm\s+exec(?:\s+--)?|yarn)\s+)?`;

const cliCommand = (invocation: string): RegExp =>
  new RegExp('^' + cliPrefix + invocation + String.raw`(?=\s|$)`, 'u');

const devScripts: Record<MobileApp['kind'], RegExp> = {
  expo: cliCommand(String.raw`expo\s+start`),
  [reactNative]: cliCommand(String.raw`(?:react-native|rnx-cli)\s+start`),
  [flutter]: cliCommand(String.raw`flutter\s+run`),
};

const standaloneMetro = cliCommand('metro');

const startsMetro = (command: string): boolean =>
  standaloneMetro.test(command) ||
  Object.values(devScripts).some((start) => start.test(command));

type Row = RunStatusResult['configurations'][number];

export interface TargetSources {
  checkoutPath: string;
  apps: MobileApp[];
  file: RunConfigurations;
  rows: Row[];
}

export type Found = { target: PlayTarget; ready: boolean; starting?: boolean };

const where = (checkoutPath: string, folder: string): string =>
  relative(checkoutPath, folder) || '.';

const sameAppFolder = (left: string, right: string): boolean =>
  resolve(left) === resolve(right);

const toolchainLabel = (kind: MobileApp['kind']): string => {
  if (kind === 'expo') return 'Expo';

  if (kind === flutter) return 'Flutter';

  return 'React Native';
};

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

  const namePrefix = name ? name + ' · ' : '';

  const built: PlayTarget = {
    ...target,
    kind: app.kind,
    label: `${namePrefix}${basename(app.folder)} · ${toolchainLabel(app.kind)}`,
    detail: `${folder} · ${how}`,
    root: app.folder,
    bundleId: app.bundleId,
  };

  // Only an Expo development client opens from a URL; a bare app is told its Metro when it launches.
  if (app.kind === 'expo') built.scheme = `exp+${app.slug}`;

  return built;
};

// The toolchain a Metro command names, when it names one.
const commandKind = (command: string): MobileApp['kind'] | undefined => {
  if (/\bexpo\b/u.test(command)) return 'expo';

  if (/\bflutter\b/u.test(command)) return flutter;

  return /\b(?:react-native|rnx-cli)\b/u.test(command)
    ? reactNative
    : undefined;
};

function configuredApp(
  checkoutPath: string,
  apps: MobileApp[],
  configuration: RunConfigurations['configurations'][number],
): MobileApp | undefined {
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

  return ofKind.find(
    (candidate) =>
      sameAppFolder(candidate.folder, root) ||
      (configuration.app === undefined && ofKind.length === 1),
  );
}

// A Run Configuration that serves a development build: it says so in `app`, or it starts Metro from an app's folder.
function explicit({ checkoutPath, apps, file, rows }: TargetSources): Found[] {
  return file.configurations.flatMap((configuration) => {
    const command = configuration.command.trim();

    const servesMetro =
      startsMetro(command) && !launchesElsewhere.test(command);

    if (!configuration.app && !servesMetro) return [];

    const app = configuredApp(checkoutPath, apps, configuration);

    if (!app) return [];

    const status = rows.find(({ name }) => name === configuration.name)?.status;

    return [
      {
        ready: status === 'ready',
        starting: status === 'starting',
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

// Argo opens the selected Simulator after Metro starts.
const launchesElsewhere = /(?:^|\s)(?:--(?:android|web|ios)|-[aiw])(?=\s|=|$)/u;

const expoIosBuild = cliCommand(String.raw`expo\s+run:ios`);

const fixedDevice = /(?:^|\s)(?:--device|-d)(?=\s|=|$)/u;

function scriptRank(script: string): number {
  if (script === 'ios') return 0;

  return script === 'start' ? 1 : 2;
}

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

  return entries.flatMap(([script, source]) => {
    const command = source.trim();
    const build = app.kind === 'expo' && expoIosBuild.test(command);

    if (
      !/^\w[\w.:-]*$/u.test(script) ||
      /^(?:android|web)(?:$|[:-])/u.test(script) ||
      launchesElsewhere.test(command) ||
      (build
        ? fixedDevice.test(command)
        : !devScripts[app.kind].test(command)) ||
      seen.has(command)
    )
      return [];

    seen.add(command);

    return [
      scriptTarget(
        app,
        { checkoutPath, cwd, taken },
        { script, command, build },
      ),
    ];
  });
}

function scriptTarget(
  app: MobileApp,
  {
    checkoutPath,
    cwd,
    taken,
  }: { checkoutPath: string; cwd: string; taken: Set<string> },
  {
    script,
    command,
    build,
  }: { script: string; command: string; build: boolean },
): Found {
  const invoke = `npm run ${script} --`;

  return {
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
  };
}

type UnsavedSources = Pick<TargetSources, 'apps' | 'checkoutPath'> & {
  taken: Set<string>;
};

function unsavedSources({
  apps,
  file,
  checkoutPath,
}: TargetSources): UnsavedSources {
  return {
    apps: apps.filter(({ devClient }) => devClient),
    taken: new Set(file.configurations.map(({ name }) => name)),
    checkoutPath,
  };
}

function scripts(sources: TargetSources): Found[] {
  const { apps, taken, checkoutPath } = unsavedSources(sources);

  return apps
    .flatMap((app) => appScripts(app, checkoutPath, taken))
    .sort(
      ({ target: left }, { target: right }) =>
        iosPriority(right) - iosPriority(left),
    );
}

const iosPriority = (target: PlayTarget): number =>
  target.buildCommand === undefined ? Number(target.id.endsWith(':ios')) : 2;

const discoveredCommands: Record<MobileApp['kind'], string> = {
  expo: 'npx expo start --dev-client --port $PORT',
  // Never fetches a package: a project without react-native installed has nothing to start.
  [reactNative]: 'npx --no-install react-native start --port $PORT',
  [flutter]: 'flutter run -d "$ARGO_DEVICE_UDID"',
};

// An app with a development client and nothing that says how to start it, found by looking only.
function discovered(sources: TargetSources): Found[] {
  const { apps, taken, checkoutPath } = unsavedSources(sources);

  return apps.map((app) => ({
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
