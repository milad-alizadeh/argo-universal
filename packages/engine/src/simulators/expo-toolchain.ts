import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createProjectHashAsync } from '@expo/fingerprint';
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
  // Called when the command has done its work without exiting, such as `expo run:ios` streaming the app's log.
  settled?: (finish: () => void) => void;
}

function runBuild({ command, args, cwd, udid, settled }: Build): Promise<void> {
  return new Promise((done, fail) => {
    let ended = false;
    let output = '';

    const child = spawn(command, args, {
      cwd,
      // Its own process group, so ending the build ends the tools it started.
      detached: true,
      // No prompts: a build that waits for a key press never ends.
      env: { ...process.env, CI: '1', ARGO_DEVICE_UDID: udid },
    });

    const timer = setTimeout(() => {
      if (child.pid !== undefined) process.kill(-child.pid, 'SIGTERM');
    }, buildTimeoutMs);

    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-maxOutputCharacters);
      });

    child.on('error', fail);
    child.on('close', (code) => {
      clearTimeout(timer);

      if (code === 0 || ended) return done();
      fail(failureOf(output, code));
    });

    settled?.(() => {
      ended = true;

      if (child.pid !== undefined) process.kill(-child.pid, 'SIGTERM');
    });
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
): (finish: () => void) => void {
  return (finish) => {
    void (async (): Promise<void> => {
      while (Date.now() - since < buildTimeoutMs) {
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

async function buildWithExpo({
  root,
  udid,
  bundleId,
}: {
  root: string;
  udid: string;
  bundleId: string;
}): Promise<void> {
  // Prebuild again so a change to app.json or a config plugin reaches the native project before it is built.
  if (await generatesIos(root))
    await runBuild({
      command: 'npx',
      args: ['expo', 'prebuild', '--platform', 'ios'],
      cwd: root,
      udid,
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
    settled: endWhenInstalled({ udid, bundleId }, Date.now()),
  });
}

/*
 * Expo's own tools: the fingerprint hashes the native inputs for iOS. A build runs prebuild for a project that generates its
 * ios folder, then `expo run:ios`, which builds the development client with Xcode and installs it on the device without
 * starting a Metro of its own.
 */
export const expoToolchain: NativeToolchain = {
  fingerprint: (root) =>
    createProjectHashAsync(root, { platforms: ['ios'], silent: true }),
  build: ({ root, udid, bundleId, command }) =>
    command === undefined
      ? buildWithExpo({ root, udid, bundleId })
      : runBuild({
          command: '/bin/sh',
          args: ['-c', command],
          cwd: root,
          udid,
        }),
};
