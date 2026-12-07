import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { bundleProblems } from '../src/packaging/bundle-check';
import { carriedResources } from '../src/packaging/bundle-identity';
import { builtBundlePath } from '../src/packaging/bundle-paths';
import { plistFacts } from '../src/packaging/bundle-plist';

/*
 * Reads the Argo.app the build just wrote and fails when it is not the app macOS should treat as Argo. The build
 * writes a macOS bundle only on a Mac, so on every other platform there is nothing to read.
 */

const plutil = '/usr/bin/plutil';

const readInfoPlist = (appPath: string): string =>
  execFileSync(
    plutil,
    ['-convert', 'json', '-o', '-', path.join(appPath, 'Contents/Info.plist')],
    { encoding: 'utf8' },
  );

const presentResources = (appPath: string): string[] =>
  carriedResources.filter((resource): boolean =>
    existsSync(path.join(appPath, 'Contents/Resources', resource)),
  );

if (process.platform !== 'darwin') {
  console.log('check-bundle: no macOS bundle to read on this platform');
  process.exit(0);
}

const appPath = builtBundlePath();

if (!existsSync(appPath)) {
  console.error(`check-bundle: no bundle at ${appPath}`);
  process.exit(1);
}

const problems = bundleProblems(
  plistFacts(readInfoPlist(appPath), presentResources(appPath)),
);

for (const problem of problems) console.error(`check-bundle: ${problem}`);

const verdict =
  problems.length === 0
    ? 'is Argo.app'
    : `has ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`;

console.log(`check-bundle: ${appPath} ${verdict}`);

process.exit(problems.length > 0 ? 1 : 0);
