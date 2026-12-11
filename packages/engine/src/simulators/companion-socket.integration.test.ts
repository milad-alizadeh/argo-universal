import { chmod, mkdtemp, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import {
  ensureSocketBase,
  escapeRegex,
  ownerOf,
  socketFolderFor,
  socketIn,
} from './companion-socket';

// macOS holds fewer than 104 bytes in a socket path.
const sunPathLimit = 104;

const udid = '7C87E397-03E1-46D2-9DD6-531A5C4E4122';

const ownerOnly = 0o700;

const modeOf = async (path: string): Promise<number> =>
  (await stat(path)).mode % 0o1000;

// The base is fixed, so a long TMPDIR cannot lengthen it; the pid is at its widest here.
it('keeps the socket path under the macOS limit for a 36-character udid', () => {
  expect(socketIn(socketFolderFor(udid, 4_194_304)).length).toBeLessThan(
    sunPathLimit,
  );
});

it('gives every start a folder of its own', () => {
  expect(socketFolderFor(udid)).not.toBe(socketFolderFor(udid));
});

it('names the Server that owns a folder, and no other name', () => {
  const folder = socketFolderFor(udid, 1234).split('/').at(-1) ?? '';

  expect(ownerOf(folder)).toBe(1234);
  expect(ownerOf('someone-elses')).toBeUndefined();
});

it('escapes regular expression characters in a path', () => {
  expect(new RegExp(escapeRegex('a/b.c+d(1)')).test('a/b.c+d(1)')).toBe(true);
  expect(new RegExp(escapeRegex('a/b.c')).test('a/bXc')).toBe(false);
});

async function inFolder(): Promise<string> {
  const base = await mkdtemp(join(tmpdir(), 'argo-base-'));

  onTestFinished(() => rm(base, { recursive: true, force: true }));

  return base;
}

it('makes a missing base owner-only and accepts it', async () => {
  const base = join(await inFolder(), 'argo-1');

  await ensureSocketBase(base);

  expect(await modeOf(base)).toBe(ownerOnly);
});

it('refuses a base that others can open, and leaves its mode alone', async () => {
  const base = await inFolder();

  await chmod(base, 0o777);

  await expect(ensureSocketBase(base)).rejects.toThrow(/opened by others/u);
  expect(await modeOf(base)).toBe(0o777);
});

it('refuses a base that is a symlink', async () => {
  const folder = await inFolder();
  const link = join(folder, 'link');

  await symlink(folder, link);

  await expect(ensureSocketBase(link)).rejects.toThrow(/not a plain folder/u);
});

it('refuses a base another user owns', async () => {
  const base = await inFolder();

  await chmod(base, ownerOnly);

  await expect(
    ensureSocketBase(base, (process.getuid?.() ?? 0) + 1),
  ).rejects.toThrow(/another user/u);
});
