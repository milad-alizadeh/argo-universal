import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from './git';

const isEnvFile = (name: string): boolean => name.startsWith('.env');

// Dependencies hold no env file of the person's; walking them would take seconds.
const skipped = new Set(['node_modules', '.git']);

async function folderHoldsEnvFile(folder: string): Promise<boolean> {
  const entries = await readdir(folder, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      if (isEnvFile(entry.name)) return true;
      continue;
    }

    if (skipped.has(entry.name)) continue;

    if (await folderHoldsEnvFile(join(folder, entry.name))) return true;
  }

  return false;
}

type IgnoredEnvFiles = {
  // An ignored env file Git names itself; `git clean -e '!.env*'` spares it.
  listed: boolean;
  // One inside a wholly ignored folder, which `git clean -X` removes whole.
  inIgnoredFolder: boolean;
};

// Git lists a wholly ignored folder once, so the folders it names are searched too.
export async function findIgnoredEnvFiles(
  path: string,
): Promise<IgnoredEnvFiles> {
  const found = { listed: false, inIgnoredFolder: false };

  const ignored = await git(path, [
    'ls-files',
    '--others',
    '--ignored',
    '--exclude-standard',
    '--directory',
    '--no-empty-directory',
    '-z',
  ]);

  for (const entry of ignored.split('\0').filter(Boolean)) {
    const name = entry.replace(/\/$/, '').split('/').at(-1) ?? '';

    if (isEnvFile(name)) found.listed = true;
    else if (entry.endsWith('/') && !skipped.has(name))
      found.inIgnoredFolder ||= await folderHoldsEnvFile(join(path, entry));
  }

  return found;
}
