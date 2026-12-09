import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { arch } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { createProjectHashAsync } from '@expo/fingerprint';
import { shellEnvironment } from '../agents';
import type { NativeToolchain } from './play-ports';
import { appContainer } from './simctl-host';

const maxOutputCharacters = 20_000;

const minuteMs = 60_000;

const buildMinutes = 30;

const buildTimeoutMs = buildMinutes * minuteMs;

const tailCharacters = 600;

const pollEveryMs = 1_000;

// Once the app is installed, its launch gets a moment to finish before the log stream `expo run:ios` leaves open is ended.
const launchGraceMs = 4_000;

// A failed build says why in its last lines; the rest is Xcode's log.
const failureOf = (output: string, code: number | null): Error =>
  new Error(
    output.trim() === ''
      ? `The native build exited with code ${code}.`
      : `The native build failed. ${output.trim().slice(-tailCharacters)}`,
  );

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

interface Build {
  command: string;
  args: string[];
  cwd: string;
  udid: string;
  env: Record<string, string>;
  signal: AbortSignal;
  /*
   * Called when the command has done its work without exiting, such as `expo run:ios` streaming the app's log. `stop` ends
   * when the build is stopped or the command exits.
   */
  settled?: (finish: () => void, stop: AbortSignal) => void;
}

// Ends the child and every tool it started, which share its process group.
const groupEnder = (child: ChildProcess) => (): void => {
  // The group may be gone already.
  if (child.pid === undefined) return;

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
};

// Runs `end` when the signal ends, or now when it already has. Returns what stops following it.
function followSignal(signal: AbortSignal, end: () => void): () => void {
  signal.addEventListener('abort', end, { once: true });

  if (signal.aborted) end();

  return () => signal.removeEventListener('abort', end);
}

// The end of what the child printed, which says why a build failed.
function lastOutput(child: ChildProcess): () => string {
  let output = '';

  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-maxOutputCharacters);
    });

  return () => output;
}

async function runBuild({
  command,
  args,
  cwd,
  udid,
  env,
  signal,
  settled,
}: Build): Promise<void> {
  const login = await shellEnvironment(cwd);

  return new Promise((done, fail) => {
    const exited = new AbortController();

    const child = spawn(command, args, {
      cwd,
      // Its own process group, so ending the build ends the tools it started.
      detached: true,
      // No prompts: a build that waits for a key press never ends.
      env: { ...login, ...env, CI: '1', ARGO_DEVICE_UDID: udid },
    });

    const end = groupEnder(child);
    const output = lastOutput(child);
    const timer = setTimeout(end, buildTimeoutMs);
    let finished = false;

    const unfollow = followSignal(signal, end);

    child.on('error', (error) => {
      clearTimeout(timer);
      exited.abort();
      fail(error);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      exited.abort();
      unfollow();

      if (signal.aborted)
        return fail(new Error('The native build was stopped.'));

      if (code === 0 || finished) return done();
      fail(failureOf(output(), code));
    });

    settled?.(
      () => {
        finished = true;
        end();
      },
      AbortSignal.any([signal, exited.signal]),
    );
  });
}

// Whether the build installed a new copy of the app on the device since `since`.
async function installedSince(
  udid: string,
  bundleId: string,
  since: number,
): Promise<boolean> {
  try {
    const { mtimeMs } = await stat(await appContainer(udid, bundleId));

    return mtimeMs > since;
  } catch {
    // An app not installed yet has no container.
    return false;
  }
}

// `expo run:ios` installs, launches and then streams the app's log for as long as it runs; the install is the build's end.
function endWhenInstalled(
  { udid, bundleId }: { udid: string; bundleId: string },
  since: number,
): (finish: () => void, stop: AbortSignal) => void {
  return (finish, signal) => {
    void (async (): Promise<void> => {
      while (!signal.aborted && Date.now() - since < buildTimeoutMs) {
        if (await installedSince(udid, bundleId, since)) {
          await sleep(launchGraceMs);

          return finish();
        }

        await sleep(pollEveryMs);
      }
    })();
  };
}

// A project that generates its ios folder keeps it out of git (continuous native generation), so its native config lives in app.json.
async function generatesIos(root: string): Promise<boolean> {
  const ignore = await readFile(join(root, '.gitignore'), 'utf8').catch(
    () => '',
  );

  return ignore.split('\n').some((line) => /^\/?ios\/?$/u.test(line.trim()));
}

type Request = Parameters<NativeToolchain['build']>[0];

// A device id and a bundle id reach a command line, so neither may read as an option or carry a shell word.
const safeWord = /^[A-Za-z0-9][A-Za-z0-9.-]*$/u;

async function buildWithExpo({
  root,
  udid,
  bundleId,
  env,
  signal,
}: Request): Promise<void> {
  // Prebuild again so a change to app.json or a config plugin reaches the native project before it is built.
  if (await generatesIos(root))
    await runBuild({
      command: 'npx',
      args: ['expo', 'prebuild', '--platform', 'ios'],
      cwd: root,
      udid,
      env,
      signal,
    });

  await runBuild({
    command: 'npx',
    args: [
      'expo',
      'run:ios',
      '--no-bundler',
      '--device',
      udid,
      '--configuration',
      'Debug',
    ],
    cwd: root,
    udid,
    env,
    signal,
    settled: endWhenInstalled({ udid, bundleId }, Date.now()),
  });
}

/*
 * The community CLI builds the Debug configuration, installs it on the device and leaves Metro to Play's Run, whose port the
 * app is told at launch: nothing about the Metro port is built in. It never fetches a package that the project lacks.
 */
export const reactNativeBuildArgs = (udid: string): string[] => [
  '--no-install',
  'react-native',
  'run-ios',
  '--no-packager',
  '--udid',
  udid,
  '--mode',
  'Debug',
];

async function buildWithReactNative({
  root,
  udid,
  env,
  signal,
}: Request): Promise<void> {
  await runBuild({
    command: 'npx',
    args: reactNativeBuildArgs(udid),
    cwd: root,
    udid,
    env,
    signal,
  });
}

// `flutter run` builds, installs and starts the app on the leased Simulator.
async function buildWithFlutter({
  root,
  udid,
  env,
  signal,
}: Request): Promise<void> {
  await runBuild({
    command: 'flutter',
    args: ['run', '-d', udid, '--no-pub'],
    cwd: root,
    udid,
    env,
    signal,
  });
}

const execute = promisify(execFile);

let tag: Promise<string> | undefined;

// The Xcode build and the CPU, read once: a build made by another Xcode or for another CPU does not fit.
function toolchainTag(): Promise<string> {
  tag ??= execute('xcrun', ['xcodebuild', '-version']).then(
    ({ stdout }) => `${stdout.trim().replaceAll(/\s+/gu, '-')}|${arch()}`,
    () => `unknown-xcode|${arch()}`,
  );

  return tag;
}

// Expo starts its config loader from the installed package, so keep that package out of the Engine bundle.
const requireFromToolchain = createRequire(import.meta.url);

function fingerprint(root: string): Promise<string> {
  const expo: { createProjectHashAsync: typeof createProjectHashAsync } =
    requireFromToolchain('@expo/fingerprint');

  return expo.createProjectHashAsync(root, {
    platforms: ['ios'],
    silent: true,
  });
}

/*
 * The native build's tools. The fingerprint hashes the native inputs for iOS, for Expo and bare React Native alike. An Expo
 * build runs prebuild for a project that generates its ios folder, then `expo run:ios`, which builds the development client
 * with Xcode and installs it on the device without starting a Metro of its own; a bare React Native build is `react-native
 * run-ios`. A project's own build command replaces either.
 */
export const nativeToolchain: NativeToolchain = {
  fingerprint,
  build: (request) => {
    const { root, udid, bundleId, command, env, signal } = request;

    if (!safeWord.test(udid) || !safeWord.test(bundleId))
      return Promise.reject(new Error('That device or app id is not valid.'));

    if (command === undefined) {
      if (request.kind === 'expo') return buildWithExpo(request);

      if (request.kind === 'flutter') return buildWithFlutter(request);

      return buildWithReactNative(request);
    }

    return runBuild({
      command: '/bin/sh',
      args: ['-c', command],
      cwd: root,
      udid,
      env,
      signal,
    });
  },
  environment: toolchainTag,
};
