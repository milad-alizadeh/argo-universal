import path from 'node:path';
import { bundleDisplayName, resourceFolders } from './bundle-identity';

// Where the packaging build reads from and writes to, so the staging and the built bundle are named in one place.

const desktopDirectory = path.resolve(import.meta.dirname, '../..');

export const repositoryRoot = path.resolve(desktopDirectory, '../..');

/*
 * Beside the packaged bundle rather than under .vite, which the Vite plugin empties in the same build step that
 * lays these out.
 */
export const stagingDirectory = path.join(
  desktopDirectory,
  'out/bundle-resources',
);

// The folders `packagerConfig.extraResource` copies into Contents/Resources.
export const bundleResourcePaths = Object.values(resourceFolders).map(
  (folder): string => path.join(stagingDirectory, folder),
);

// Where Electron Forge writes the bundle for this Mac's architecture.
export const builtBundlePath = (): string =>
  path.join(
    desktopDirectory,
    'out',
    `${bundleDisplayName}-darwin-${process.arch}`,
    `${bundleDisplayName}.app`,
  );
