import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

// How the pool tells other Servers on this Mac, and learns from them, which devices a Server that is gone left behind.
export interface PoolServers {
  // Lists this Server, with its registry, where every Server's pool can find it.
  register: () => Promise<void>;
  // Hands each dead Server's devices to `handle` and forgets that Server once `handle` has settled; one that throws stays listed.
  reap: (handle: (udids: string[]) => Promise<void>) => Promise<void>;
}

const Entry = z.object({ pid: z.number(), registry: z.string() });

const Devices = z.object({ devices: z.array(z.object({ udid: z.string() })) });

// The booted devices among `udids` shut down, except the ones in `own`, which the pool's own plan decides.
export async function shutDownLeft(
  host: {
    list: () => Promise<{ udid: string; booted: boolean }[]>;
    shutdown: (udid: string) => Promise<void>;
  },
  udids: readonly string[],
  own: ReadonlySet<string>,
): Promise<void> {
  const up = new Set(
    (await host.list()).flatMap(({ udid, booted }) => (booted ? [udid] : [])),
  );

  await Promise.all(
    udids.flatMap((udid) =>
      up.has(udid) && !own.has(udid) ? [host.shutdown(udid)] : [],
    ),
  );
}

const missing = (error: NodeJS.ErrnoException): undefined => {
  if (error.code === 'ENOENT') return void 0;

  throw error;
};

// Signal 0 only asks whether the process exists; a process of another user exists too, though we may not signal it.
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return error instanceof Error && 'code' in error && error.code === 'EPERM';
  }
};

/*
 * One small file per Server in a folder every Server on this Mac shares, named by its process id and holding its registry's
 * path. A Server that dies leaves its file, so a later Server finds the devices it booted and shuts them down.
 */
export class FileServerIndex implements PoolServers {
  public constructor(
    private readonly folder: string,
    private readonly registry: string,
  ) {}

  public async register(): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    await writeFile(
      join(this.folder, `${process.pid}.json`),
      JSON.stringify({ pid: process.pid, registry: this.registry }),
    );
  }

  public async reap(handle: (udids: string[]) => Promise<void>): Promise<void> {
    const names = await readdir(this.folder).catch((): string[] => []);

    for (const name of names)
      await this.reapOne(join(this.folder, name), handle);
  }

  private async reapOne(
    file: string,
    handle: (udids: string[]) => Promise<void>,
  ): Promise<void> {
    const text = await readFile(file, 'utf8').catch(missing);
    const entry = Entry.safeParse(text === undefined ? null : JSON.parse(text));

    if (!entry.success || alive(entry.data.pid)) return;

    const registry = await readFile(entry.data.registry, 'utf8').catch(missing);

    const devices =
      registry === undefined ? [] : Devices.parse(JSON.parse(registry));

    await handle(
      Array.isArray(devices) ? [] : devices.devices.map(({ udid }) => udid),
    );
    await rm(file, { force: true });
  }
}
