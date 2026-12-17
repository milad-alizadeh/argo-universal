import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

// How the pool tells other Servers on this Mac, and learns from them, which devices a Server that is gone left behind.
export interface PoolServers {
  // Lists this Server, with its registry, where every Server's pool can find it.
  register: () => Promise<void>;
  // Hands each dead Server's devices to `shutDown` and forgets that Server once it has settled. An entry that cannot be read is dropped; one whose devices could not be shut down stays listed for the next sweep.
  reap: (shutDown: (udids: string[]) => Promise<void>) => Promise<void>;
}

type ShutDownHost = Parameters<typeof shutDownLeft>[0];

// Shuts down the booted devices dead Servers left, except this pool's own. A failure leaves them for the next sweep.
export async function reapDeadServers(
  servers: PoolServers | undefined,
  { host, own }: { host: ShutDownHost; own: ReadonlySet<string> },
): Promise<void> {
  await servers
    ?.reap((udids) => shutDownLeft(host, udids, own))
    .catch(() => void 0);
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

// A file that is gone or damaged is as if it listed nothing.
async function readJson<Parsed>(
  file: string,
  schema: z.ZodType<Parsed>,
): Promise<Parsed | undefined> {
  try {
    return schema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return void 0;
  }
}

const readEntry = (file: string): Promise<z.output<typeof Entry> | undefined> =>
  readJson(file, Entry);

const devicesOf = async (registry: string): Promise<string[]> =>
  (await readJson(registry, Devices))?.devices.map(({ udid }) => udid) ?? [];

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

  public async reap(
    shutDown: (udids: string[]) => Promise<void>,
  ): Promise<void> {
    const names = await readdir(this.folder).catch((): string[] => []);

    // One entry that cannot be handled never stops the ones after it.
    for (const name of names.sort())
      await this.reapOne(join(this.folder, name), shutDown).catch(() => void 0);
  }

  private async reapOne(
    file: string,
    shutDown: (udids: string[]) => Promise<void>,
  ): Promise<void> {
    const entry = await readEntry(file);

    if (entry === undefined) {
      await rm(file, { force: true });

      return;
    }

    if (alive(entry.pid)) return;

    await shutDown(await devicesOf(entry.registry));
    await rm(file, { force: true });
  }
}
