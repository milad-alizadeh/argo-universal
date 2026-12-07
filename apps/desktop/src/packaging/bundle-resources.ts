import { existsSync } from 'node:fs';
import { cp, mkdir, rm, symlink } from 'node:fs/promises';
import path from 'node:path';
import { productCompatibility } from '@repo/contracts/product-identity';
import { resourceFolders } from './bundle-identity';
import { repositoryRoot, stagingDirectory } from './bundle-paths';

/*
 * Lays out the folders `extraResource` copies into Contents/Resources, so the main process finds the CLI and the
 * universal app's web export beside its app path.
 */

const webExportDirectory = path.join(repositoryRoot, 'apps/universal-app/dist');

async function stageWebExport(): Promise<void> {
  if (!existsSync(webExportDirectory))
    throw new Error(
      `No web export at ${webExportDirectory}; run \`pnpm package:mac\`, which builds it first`,
    );

  await cp(
    webExportDirectory,
    path.join(stagingDirectory, resourceFolders.webExport, 'dist'),
    { recursive: true },
  );
}

/*
 * A copy of the launcher, not a link to it: Node resolves a linked launcher's packages beside the original. Its two
 * packages are absolute links into this repository, which is where the Supervisor's TypeScript and its Node modules
 * live; a self-contained Server is a later release task (spec #3088).
 */
async function stageCli(): Promise<void> {
  const cli = path.join(stagingDirectory, resourceFolders.cli);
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
