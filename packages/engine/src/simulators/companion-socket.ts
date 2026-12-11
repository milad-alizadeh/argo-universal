import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/*
 * Where a companion listens (ADR-0070): a socket in a folder only this user can open. The path stays short on purpose, since
 * a Unix socket path holds fewer than 104 bytes on macOS and `tmpdir()` alone can take half of that.
 *
 * The folder is `<base>/<server pid>-<udid hash>-<nonce>`: the pid tells one Server's companions from another's, the hash
 * names the device, and the nonce gives every start a folder of its own, so an old companion's cleanup never reaches a new one.
 */
export const socketBase = (): string =>
  join('/tmp', `argo-${process.getuid?.() ?? 0}`);

const hashLength = 8;

const nonceBytes = 3;

export const udidHash = (udid: string): string =>
  createHash('sha256').update(udid).digest('hex').slice(0, hashLength);

export const socketFolderFor = (udid: string, pid = process.pid): string =>
  join(
    socketBase(),
    [pid, udidHash(udid), randomBytes(nonceBytes).toString('hex')].join('-'),
  );

export const socketIn = (folder: string): string => join(folder, 'c.sock');

// The Server pid a socket folder's name starts with, or undefined for a name that is not one of ours.
export function ownerOf(folderName: string): number | undefined {
  const match = /^(\d+)-[0-9a-f]+-[0-9a-f]+$/u.exec(folderName);

  return match?.[1] === undefined ? undefined : Number(match[1]);
}

export const escapeRegex = (text: string): string =>
  text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

// The group and other permission bits are the mode's low six; any set means someone else can open the folder.
const groupAndOtherSpan = 0o100;

const ownerOnly = 0o700;

/*
 * Makes the base if it is missing, then requires a real directory this user owns that nobody else can open. Someone else's
 * folder, a symlink or a loose mode is refused, never changed or adopted, since a socket in it could be read or replaced.
 */
export async function ensureSocketBase(
  base = socketBase(),
  uid = process.getuid?.() ?? 0,
): Promise<void> {
  await mkdir(base, { recursive: true, mode: ownerOnly });

  const info = await lstat(base);

  if (!info.isDirectory())
    throw new Error(`${base} is not a plain folder, so Argo will not use it.`);

  if (info.uid !== uid)
    throw new Error(
      `${base} belongs to another user, so Argo will not use it.`,
    );

  if (info.mode % groupAndOtherSpan !== 0)
    throw new Error(
      `${base} can be opened by others, so Argo will not use it.`,
    );
}
