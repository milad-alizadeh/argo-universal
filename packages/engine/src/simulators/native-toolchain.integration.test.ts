import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { shellEnvironment } from '../agents';
import { nativeToolchain, reactNativeBuildArgs } from './native-toolchain';

const udid = 'ABCD-1234';

const reactNative = 'react-native';

const bundleId = 'dev.argo.fixture';

const folder = async (): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'argo-toolchain-'));
  onTestFinished(() => rm(path, { recursive: true, force: true }));

  return path;
};

const build = async (
  command: string,
  signal = new AbortController().signal,
  root?: string,
): Promise<void> =>
  nativeToolchain.build({
    kind: 'expo',
    root: root ?? (await folder()),
    udid,
    bundleId,
    command,
    env: {},
    signal,
  });

it('runs a build command from the Checkout with the device id in its environment', async () => {
  await expect(
    build('test "$ARGO_DEVICE_UDID" = ABCD-1234'),
  ).resolves.toBeUndefined();
});

it('fails with the end of the output when the command fails', async () => {
  await expect(build('echo boom-reason; exit 3')).rejects.toThrow(
    /build failed\. boom-reason/u,
  );
});

it('ends the command and its children when the viewer moves on or the Server closes', async () => {
  const stop = new AbortController();
  const started = Date.now();
  const running = build('sleep 30 & wait', stop.signal);

  setTimeout(() => stop.abort(), 200);

  await expect(running).rejects.toThrow(/stopped/u);
  expect(Date.now() - started).toBeLessThan(5_000);
});

it('does not run when it is already stopped', async () => {
  const stop = new AbortController();
  stop.abort();

  await expect(build('sleep 30', stop.signal)).rejects.toThrow(/stopped/u);
});

it('rejects instead of throwing when the folder is missing', async () => {
  await expect(
    build('true', undefined, '/nonexistent/argo-2625'),
  ).rejects.toThrow(/ENOENT/u);
});

it('refuses a device or app id that could read as an option', async () => {
  const signal = new AbortController().signal;
  const root = await folder();

  for (const bad of ['--help', '-x', 'a b', 'a;rm', ''])
    await expect(
      nativeToolchain.build({
        kind: reactNative,
        root,
        udid: bad,
        bundleId,
        command: 'true',
        env: {},
        signal,
      }),
    ).rejects.toThrow(/not valid/u);

  await expect(
    nativeToolchain.build({
      kind: reactNative,
      root,
      udid,
      bundleId: '--erase',
      command: 'true',
      env: {},
      signal,
    }),
  ).rejects.toThrow(/not valid/u);
});

it('runs a build command in the login shell’s environment with the Run’s own values on top', async () => {
  const root = await folder();
  const login = await shellEnvironment(root);

  await expect(
    nativeToolchain.build({
      kind: reactNative,
      root,
      udid,
      bundleId,
      command: `test "$PATH" = '${login['PATH']}' && test "$FROM_RUN" = one`,
      env: { FROM_RUN: 'one' },
      signal: new AbortController().signal,
    }),
  ).resolves.toBeUndefined();
});

it('builds a bare React Native app with the community CLI for the one device, never fetching a package or starting Metro', () => {
  expect(reactNativeBuildArgs(udid)).toEqual([
    '--no-install',
    'react-native',
    'run-ios',
    '--no-packager',
    '--udid',
    'ABCD-1234',
    '--mode',
    'Debug',
  ]);
});

it('runs a project’s own build command for a bare React Native app too', async () => {
  const root = await folder();

  await expect(
    nativeToolchain.build({
      kind: reactNative,
      root,
      udid,
      bundleId,
      command: 'test "$ARGO_DEVICE_UDID" = ABCD-1234',
      env: {},
      signal: new AbortController().signal,
    }),
  ).resolves.toBeUndefined();
});
