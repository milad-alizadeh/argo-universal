import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

const Workspaces = z.union([
  z.array(z.string()),
  z
    .object({ packages: z.array(z.string()) })
    .transform(({ packages }) => packages),
]);

const Manifest = z.object({ workspaces: Workspaces.optional() });

// The package patterns of a pnpm workspace file: the quoted or bare items under its `packages:` key.
function pnpmPatterns(text: string): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^packages:\s*$/u.test(line));

  if (start === -1) return [];

  const patterns: string[] = [];

  for (const line of lines.slice(start + 1)) {
    const item = /^\s+-\s+(?:'([^']*)'|"([^"]*)"|([^\s#]+))\s*(?:#.*)?$/u.exec(
      line,
    );

    if (!item) break;
    patterns.push(item[1] ?? item[2] ?? item[3] ?? '');
  }

  return patterns;
}

async function patternsOf(checkoutPath: string): Promise<string[]> {
  const manifest = await readFile(join(checkoutPath, 'package.json'), 'utf8')
    .then((text) => Manifest.safeParse(JSON.parse(text)))
    .catch(() => void 0);

  const pnpm = await readFile(
    join(checkoutPath, 'pnpm-workspace.yaml'),
    'utf8',
  ).catch(() => '');

  return [
    ...(manifest?.success ? (manifest.data.workspaces ?? []) : []),
    ...pnpmPatterns(pnpm),
  ];
}

// Only `folder/name` and `folder/*` patterns stay inside the Checkout; globs of any other kind, negations and escapes are left out.
const plain = /^(?:[A-Za-z0-9._@-]+\/)*(?:[A-Za-z0-9._@-]+|\*)$/u;

const folderOf = async (
  checkoutPath: string,
  pattern: string,
): Promise<string[]> => {
  const trimmed = pattern.replace(/^\.\//u, '').replace(/\/$/u, '');

  if (!plain.test(trimmed) || trimmed.split('/').includes('..')) return [];

  if (!trimmed.endsWith('/*')) return [join(checkoutPath, trimmed)];

  const parent = join(checkoutPath, trimmed.slice(0, -2));
  const names = await readdir(parent).catch(() => []);

  return names
    .filter((name) => !name.startsWith('.') && name !== 'node_modules')
    .map((name) => join(parent, name));
};

/*
 * The folders a Checkout may keep an app in: its root, each folder under `apps`, and the folders its workspaces name. Any
 * other folder is not looked in.
 */
export async function appFolders(checkoutPath: string): Promise<string[]> {
  const patterns = ['apps/*', ...(await patternsOf(checkoutPath))];

  const folders = await Promise.all(
    patterns.map((pattern) => folderOf(checkoutPath, pattern)),
  );

  return [...new Set([checkoutPath, ...folders.flat()])];
}
