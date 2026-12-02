import { execFile } from 'node:child_process';
import { createProjectHashAsync } from '@expo/fingerprint';
import type { NativeToolchain } from './play-ports';

const maxOutputBytes = 67_108_864;

const minuteMs = 60_000;

const buildMinutes = 30;

const buildTimeoutMs = buildMinutes * minuteMs;

const tailCharacters = 600;

type BuildFailure = Error & { stdout?: string; stderr?: string };

// A failed build says why in its last lines; the rest is Xcode's log.
const failureOf = (error: BuildFailure): Error => {
  const output = `${error.stderr ?? ''}\n${error.stdout ?? ''}`.trim();

  return new Error(
    output === ''
      ? error.message
      : `The native build failed. ${output.slice(-tailCharacters)}`,
  );
};

const runBuild = (
  command: string,
  args: string[],
  { cwd, udid }: { cwd: string; udid: string },
): Promise<void> =>
  new Promise((done, fail) => {
    execFile(
      command,
      args,
      {
        cwd,
        maxBuffer: maxOutputBytes,
        timeout: buildTimeoutMs,
        // No prompts: a build that waits for a key press never ends.
        env: { ...process.env, CI: '1', ARGO_DEVICE_UDID: udid },
      },
      (error) => (error ? fail(failureOf(error)) : done()),
    );
  });

/*
 * Expo's own tools: the fingerprint hashes the native inputs for iOS, and `expo run:ios` runs prebuild when the project has no
 * ios folder, builds the development client with Xcode and installs it on the device, without starting a Metro of its own.
 */
export const expoToolchain: NativeToolchain = {
  fingerprint: (root) =>
    createProjectHashAsync(root, { platforms: ['ios'], silent: true }),
  build: ({ root, udid, command }) =>
    command === undefined
      ? runBuild(
          'npx',
          [
            'expo',
            'run:ios',
            '--no-bundler',
            '--device',
            udid,
            '--configuration',
            'Debug',
          ],
          { cwd: root, udid },
        )
      : runBuild('/bin/sh', ['-c', command], { cwd: root, udid }),
};
