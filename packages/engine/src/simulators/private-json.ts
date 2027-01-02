import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRejectionCounter } from '@repo/machine-log';
import type { z } from 'zod';

const rejections = createRejectionCounter('Simulator Backends');

const privateFolder = 0o700;

const privateFile = 0o600;

/*
 * One small file the Simulator Backends keep under the Server's home. It is written whole beside itself and renamed over, one
 * write at a time, so neither a crash nor a second write leaves half of it.
 */
export class PrivateJson<Value> {
  private readonly folder: string;
  private readonly path: string;
  private writing: Promise<void> = Promise.resolve();

  public constructor(
    home: string,
    name: string,
    private readonly schema: z.ZodType<Value>,
  ) {
    this.folder = join(home, 'simulator-backends');
    this.path = join(this.folder, name);
  }

  // Read once as the Server starts. Nothing when the file was never written; one that cannot be read is reported.
  public read(): Value | undefined {
    if (!existsSync(this.path)) return undefined;

    try {
      return this.schema.parse(JSON.parse(readFileSync(this.path, 'utf8')));
    } catch (error) {
      rejections.report(`unreadable ${this.path}`, error);

      return undefined;
    }
  }

  public write(value: Value): Promise<void> {
    const written = this.writing
      .catch(() => void 0)
      .then(() => this.replace(value));

    this.writing = written;

    return written;
  }

  private async replace(value: Value): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: privateFolder });

    const staged = `${this.path}.${randomUUID()}.tmp`;

    await writeFile(staged, JSON.stringify(value), { mode: privateFile });
    await rename(staged, this.path);
  }
}
