import { createHash, randomUUID } from 'node:crypto';
import {
  chmod,
  cp,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { RunCheckout } from '../runs';
import type { BuildOnDevice, BuildStore } from './play-ports';
import { appContainer } from './simctl-host';

// A device's entry: the build key it holds and the Checkout that opened the app. An older index kept the key alone.
const Entry = z.union([
  z.string().transform((key) => ({ key, checkout: undefined })),
  z.object({
    key: z.string(),
    checkout: z
      .object({ projectId: z.string(), checkoutPath: z.string() })
      .optional(),
  }),
]);

const Installed = z.record(z.string(), Entry);

type Index = z.output<typeof Installed>;

const folderNameLength = 32;

const privateFolder = 0o700;

const privateFile = 0o600;

// Builds kept beyond this are removed, least recently used first; and so are device entries beyond the other cap.
const keptBuilds = 4;

const keptDevices = 50;

const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, folderNameLength);

const deviceKey = ({ udid, bundleId }: BuildOnDevice): string =>
  `${udid}|${bundleId}`;

/*
 * Development builds kept under the Server's home, one folder per key (fingerprint, platform, profile and toolchain), and a
 * small index of which key each device holds and which Checkout opened it. An index that is missing or unreadable says nothing
 * is known, which means build.
 */
export class FolderBuildStore implements BuildStore {
  private readonly folder: string;

  public constructor(home: string) {
    this.folder = join(home, 'simulator-builds');
  }

  public async cached(key: string): Promise<string | undefined> {
    const path = this.appOf(key);

    const kept = await stat(path).then(
      () => true,
      () => false,
    );

    if (!kept) return void 0;

    // Used just now, so it is the last to go.
    const now = new Date();
    await utimes(join(path, '..'), now, now).catch(() => void 0);

    return path;
  }

  public async keep(
    key: string,
    { udid, bundleId }: BuildOnDevice,
  ): Promise<void> {
    const target = this.appOf(key);
    const staged = `${target}.${randomUUID()}.tmp`;

    await this.ensureFolder(join(target, '..'));
    await cp(await appContainer(udid, bundleId), staged, { recursive: true });
    await chmod(staged, privateFolder);
    await rm(target, { recursive: true, force: true });
    await rename(staged, target);
    await this.prune();
  }

  public async installed(device: BuildOnDevice): Promise<string | undefined> {
    return (await this.index())[deviceKey(device)]?.key;
  }

  public async markInstalled(
    device: BuildOnDevice,
    key: string,
  ): Promise<void> {
    const index = await this.index();

    await this.write({
      ...index,
      [deviceKey(device)]: { ...index[deviceKey(device)], key },
    });
  }

  public async holder(device: BuildOnDevice): Promise<RunCheckout | undefined> {
    return (await this.index())[deviceKey(device)]?.checkout;
  }

  public async claimedBy(checkout: RunCheckout): Promise<string | undefined> {
    const claimed = Object.entries(await this.index()).filter(
      ([, { checkout: holder }]) =>
        holder?.projectId === checkout.projectId &&
        holder.checkoutPath === checkout.checkoutPath,
    );

    // The device key is `udid|bundleId`; a udid holds no `|`.
    return claimed.at(-1)?.[0].split('|')[0];
  }

  public async claim(
    device: BuildOnDevice,
    checkout: RunCheckout,
  ): Promise<void> {
    const index = await this.index();
    const known = index[deviceKey(device)];

    await this.write({
      ...index,
      [deviceKey(device)]: {
        key: known?.key ?? 'unknown',
        checkout: {
          projectId: checkout.projectId,
          checkoutPath: checkout.checkoutPath,
        },
      },
    });
  }

  private get indexPath(): string {
    return join(this.folder, 'installed.json');
  }

  private appOf(key: string): string {
    return join(this.folder, hashOf(key), 'App.app');
  }

  private async ensureFolder(path: string): Promise<void> {
    await mkdir(path, { recursive: true, mode: privateFolder });
    await chmod(this.folder, privateFolder);
    await chmod(path, privateFolder);
  }

  // Written whole beside the index and renamed over it, so a crash never leaves half an index.
  private async write(index: Index): Promise<void> {
    await this.ensureFolder(this.folder);

    const kept = Object.fromEntries(Object.entries(index).slice(-keptDevices));
    const staged = `${this.indexPath}.${randomUUID()}.tmp`;

    await writeFile(staged, JSON.stringify(kept), { mode: privateFile });
    await rename(staged, this.indexPath);
  }

  private async prune(): Promise<void> {
    const names = await readdir(this.folder).catch(() => []);

    const builds = await Promise.all(
      names
        .filter((name) => name !== 'installed.json')
        .map(async (name) => ({
          name,
          used: (await stat(join(this.folder, name)).catch(() => null))
            ?.mtimeMs,
        })),
    );

    const old = builds
      .filter(
        (build): build is { name: string; used: number } =>
          build.used !== undefined,
      )
      .sort((a, b) => b.used - a.used)
      .slice(keptBuilds);

    await Promise.all(
      old.map(({ name }) =>
        rm(join(this.folder, name), { recursive: true, force: true }),
      ),
    );
  }

  private async index(): Promise<Index> {
    const text = await readFile(this.indexPath, 'utf8').catch(() => '{}');

    try {
      const parsed = Installed.safeParse(JSON.parse(text));

      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }
}
