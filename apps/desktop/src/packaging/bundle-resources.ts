import { existsSync } from 'node:fs';
import { cp, mkdir, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { productCompatibility } from '@repo/contracts/product-identity';

/*
 * The desktop main process looks for the CLI and the universal app's web export beside its app path, which inside a
 * packaged bundle is Contents/Resources. `extraResource` copies a folder there under its own name, so the two folders
 * are laid out here first, before packaging, and arrive as `cli` and `universal-app`.
 */

const desktopDirectory = path.resolve(import.meta.dirname, '../..');

const repositoryRoot = path.resolve(desktopDirectory, '../..');

/*
 * Beside the packaged bundle rather than under .vite, which the Vite plugin empties in the same build step that
 * lays these out.
 */
const stagingDirectory = path.join(desktopDirectory, 'out/bundle-resources');

const resourceNames = ['cli', 'universal-app'] as const;

// The folders `packagerConfig.extraResource` copies into Contents/Resources.
export const bundleResourcePaths = resourceNames.map((name): string =>
  path.join(stagingDirectory, name),
);

const webExportDirectory = path.join(repositoryRoot, 'apps/universal-app/dist');

async function stageWebExport(): Promise<void> {
  if (!existsSync(webExportDirectory))
    throw new Error(
      `No web export at ${webExportDirectory}; run \`pnpm package:mac\`, which builds it first`,
    );

  await cp(
    webExportDirectory,
    path.join(stagingDirectory, 'universal-app/dist'),
    {
      recursive: true,
    },
  );
}

/*
 * A copy of the launcher, not a link to it: Node resolves a linked launcher's packages beside the original. Its two
 * packages are absolute links into this repository, which is where the Supervisor's TypeScript and its Node modules
 * live; a self-contained Server is a later release task (spec #3088).
 */
async function stageCli(): Promise<void> {
  const cli = path.join(stagingDirectory, 'cli');
  const modules = path.join(cli, 'node_modules');
  const launcher = `${productCompatibility.command}.mjs`;

  await mkdir(path.join(cli, 'bin'), { recursive: true });
  await mkdir(path.join(modules, '@argo'), { recursive: true });
  await mkdir(path.join(modules, '@repo'), { recursive: true });
  await cp(
    path.join(repositoryRoot, 'apps/cli/bin', launcher),
    path.join(cli, 'bin', launcher),
  );
  await symlink(
    path.join(repositoryRoot, 'packages/plugin-kit'),
    path.join(modules, '@argo/plugin-kit'),
  );
  await symlink(
    path.join(repositoryRoot, 'apps/server'),
    path.join(modules, '@repo/server'),
  );
}

// Lays the folders out afresh, so a resource a previous build carried never lingers.
export async function stageBundleResources(): Promise<void> {
  await rm(stagingDirectory, { recursive: true, force: true });
  await mkdir(stagingDirectory, { recursive: true });
  await stageWebExport();
  await stageCli();
}
