import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  escapeRegex,
  ownerOf,
  ensureSocketBase,
  socketBase,
  socketFolderFor,
  socketIn,
} from './companion-socket';
import { type IdbClient, connectIdb } from './idb-client';
import { liveTouch } from './live-touch';
import type {
  DeviceCompanions,
  DeviceConnection,
  DevicePoint,
} from './simulator-ports';

const homebrewFolders = ['/opt/homebrew/bin', '/usr/local/bin'];

const startTimeoutMs = 10_000;

const probeEveryMs = 150;

const secondMs = 1_000;

const killGraceMs = 2_000;

// Homebrew's idb_companion; the Server may start without Homebrew on its PATH, so its two folders are tried first.
const companionPath = (): string =>
  process.env['ARGO_IDB_COMPANION'] ??
  homebrewFolders
    .map((folder) => `${folder}/idb_companion`)
    .find((path) => existsSync(path)) ??
  'idb_companion';

const removeFolder = (folder: string): Promise<void> =>
  rm(folder, { recursive: true, force: true });

// SIGTERM, then SIGKILL if the companion is still there after a grace, so none outlives the Server.
function endCompanion(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;

  child.kill('SIGTERM');
  const escalation = setTimeout(() => child.kill('SIGKILL'), killGraceMs);

  child.once('exit', () => clearTimeout(escalation));
}

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    // EPERM means the process exists but is not ours to signal.
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
};

const endByFolder = (folder: string): Promise<void> =>
  new Promise((resolve) => {
    execFile(
      '/usr/bin/pkill',
      ['-f', `idb_companion .*--grpc-domain-sock ${escapeRegex(folder)}/`],
      () => resolve(),
    );
  });

/*
 * A companion a Server that has since died left behind is recognised by its own socket folder, whose name carries that
 * Server's pid. A live Server's companions, this one's included, are never touched.
 */
async function reapOrphans(): Promise<void> {
  const names = await readdir(socketBase()).catch(() => []);

  for (const name of names) {
    const owner = ownerOf(name);

    if (owner === undefined || isAlive(owner)) continue;

    const folder = join(socketBase(), name);

    await endByFolder(folder);
    await removeFolder(folder);
  }
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// Asks until the companion answers, or it exits, or the time is up.
async function untilAnswering(
  client: IdbClient,
  child: ChildProcess,
): Promise<{ width: number; height: number }> {
  const deadline = Date.now() + startTimeoutMs;

  for (;;) {
    if (child.exitCode !== null)
      throw new Error('idb_companion exited before it answered');

    try {
      const { width_points, height_points } = await client.screen();

      return { width: width_points, height: height_points };
    } catch (error) {
      if (Date.now() > deadline) throw error;

      await wait(probeEveryMs);
    }
  }
}

const inPoints = (
  { x, y }: DevicePoint,
  size: { width: number; height: number },
): DevicePoint => ({ x: x * size.width, y: y * size.height });

function linkOf(
  client: IdbClient,
  child: ChildProcess,
  size: { width: number; height: number },
): DeviceConnection {
  const closed = new Promise<void>((resolve) => {
    child.once('exit', resolve);
    child.once('error', () => resolve());
  });

  const touch = liveTouch((point) => client.touchDown(point));

  return {
    size,
    closed,
    openPrompt: client.openPrompt,
    frames: (signal) => client.video(signal),
    tap: (point) => client.tap(inPoints(point, size)),
    swipe: (from, to, durationMs) =>
      client.swipe(
        inPoints(from, size),
        inPoints(to, size),
        durationMs / secondMs,
      ),
    touch: (phase, point) => touch(phase, inPoints(point, size)),
    type: (text) => client.type(text),
    home: () => client.home(),
    // Ends the companion, never the device: it runs without --headless, so the device's life is not tied to it.
    close: () => {
      client.close();
      endCompanion(child);
    },
  };
}

/*
 * One idb_companion per Simulator, on a socket of its own (ADR-0070). It is started for a viewer and ended with it; the device
 * and every other person's device are left as they were.
 */
// A folder of this start's own, after any orphan of a dead Server is ended.
async function prepareSocket(udid: string): Promise<string> {
  await ensureSocketBase();
  await reapOrphans();

  const folder = socketFolderFor(udid);

  await mkdir(folder, { recursive: true, mode: 0o700 });

  return folder;
}

// The companion and a promise that rejects if it never starts, as a missing binary does.
interface Launched {
  child: ChildProcess;
  notStarted: Promise<never>;
}

function launch(udid: string, folder: string): Launched {
  const child = spawn(
    companionPath(),
    ['--udid', udid, '--grpc-domain-sock', socketIn(folder)],
    { stdio: 'ignore' },
  );

  // Each companion cleans only its own folder, so an old one's exit never reaches a newer start's socket.
  child.once('exit', () => void removeFolder(folder));

  const notStarted = new Promise<never>((_, reject) =>
    child.once('error', reject),
  );

  notStarted.catch(() => {});

  return { child, notStarted };
}

export class IdbCompanions implements DeviceCompanions {
  public async connect(udid: string): Promise<DeviceConnection> {
    const folder = await prepareSocket(udid);

    // A binary that is missing or will not start fails the start, and never crashes the Engine.
    const { child, notStarted } = launch(udid, folder);
    const client = connectIdb(`unix:${socketIn(folder)}`);

    try {
      const size = await Promise.race([
        untilAnswering(client, child),
        notStarted,
      ]);

      return linkOf(client, child, size);
    } catch (error) {
      client.close();
      endCompanion(child);
      await removeFolder(folder);

      throw error;
    }
  }
}
