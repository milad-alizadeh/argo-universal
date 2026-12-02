import { createHash } from 'node:crypto';
import {
  cp,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { BuildOnDevice, BuildStore } from './play-ports';
import { appContainer } from './simctl-host';

const Installed = z.record(z.string(), z.string());

const folderNameLength = 32;

const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, folderNameLength);

const deviceKey = ({ udid, bundleId }: BuildOnDevice): string =>
  `${udid}|${bundleId}`;

/*
 * Development builds kept under the Server's home, one folder per key (fingerprint, platform and profile), and a small index of
 * which key each device holds. An index that is missing or unreadable says nothing is known, which means build.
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

    return kept ? path : void 0;
  }

  public async keep(
    key: string,
    { udid, bundleId }: BuildOnDevice,
  ): Promise<void> {
    const target = this.appOf(key);
    const staged = `${target}.${process.pid}.tmp`;

    await mkdir(join(target, '..'), { recursive: true });
    await rm(staged, { recursive: true, force: true });
    await cp(await appContainer(udid, bundleId), staged, { recursive: true });
    await rm(target, { recursive: true, force: true });
    await rename(staged, target);
  }

  public async installed(device: BuildOnDevice): Promise<string | undefined> {
    return (await this.index())[deviceKey(device)];
  }

  public async markInstalled(
    device: BuildOnDevice,
    key: string,
  ): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    await writeFile(
      this.indexPath,
      JSON.stringify({ ...(await this.index()), [deviceKey(device)]: key }),
    );
  }

  private get indexPath(): string {
    return join(this.folder, 'installed.json');
  }

  private appOf(key: string): string {
    return join(this.folder, hashOf(key), 'App.app');
  }

  private async index(): Promise<Record<string, string>> {
    const text = await readFile(this.indexPath, 'utf8').catch(() => '{}');

    try {
      const parsed = Installed.safeParse(JSON.parse(text));

      return parsed.success ? parsed.data : {};
    } catch {
      return {};
    }
  }
}
