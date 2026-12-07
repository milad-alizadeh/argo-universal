import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  type BundleFacts,
  bundleProblems,
} from '../src/packaging/bundle-check';
import {
  builtBundlePath,
  carriedResources,
} from '../src/packaging/bundle-identity';

/*
 * Reads the Argo.app the build just wrote and fails when it is not the app macOS should treat as Argo. The build
 * writes a macOS bundle only on a Mac, so on every other platform there is nothing to read.
 */

const plutil = '/usr/bin/plutil';

const UrlType = z.object({
  CFBundleURLSchemes: z.array(z.string()).default([]),
});

const InfoPlist = z.object({
  CFBundleIdentifier: z.string().optional(),
  CFBundleDisplayName: z.string().optional(),
  LSMinimumSystemVersion: z.string().optional(),
  CFBundleURLTypes: z.array(UrlType).default([]),
  NSUserActivityTypes: z.array(z.string()).default([]),
});

const readInfoPlist = (appPath: string): z.infer<typeof InfoPlist> =>
  InfoPlist.parse(
    JSON.parse(
      execFileSync(
        plutil,
        [
          '-convert',
          'json',
          '-o',
          '-',
          path.join(appPath, 'Contents/Info.plist'),
        ],
        { encoding: 'utf8' },
      ),
    ),
  );

const presentResources = (appPath: string): string[] =>
  carriedResources.filter((resource): boolean =>
    existsSync(path.join(appPath, 'Contents/Resources', resource)),
  );

function readBundleFacts(appPath: string): BundleFacts {
  const plist = readInfoPlist(appPath);

  return {
    bundleIdentifier: plist.CFBundleIdentifier,
    displayName: plist.CFBundleDisplayName,
    minimumSystemVersion: plist.LSMinimumSystemVersion,
    urlSchemes: plist.CFBundleURLTypes.flatMap(
      (type): string[] => type.CFBundleURLSchemes,
    ),
    activityTypes: plist.NSUserActivityTypes,
    resources: presentResources(appPath),
  };
}

if (process.platform !== 'darwin') {
  console.log('check-bundle: no macOS bundle to read on this platform');
  process.exit(0);
}

const appPath = builtBundlePath();

if (!existsSync(appPath)) {
  console.error(`check-bundle: no bundle at ${appPath}`);
  process.exit(1);
}

const problems = bundleProblems(readBundleFacts(appPath));

for (const problem of problems) console.error(`check-bundle: ${problem}`);

console.log(`check-bundle: ${appPath}, ${problems.length} problems`);

process.exit(problems.length > 0 ? 1 : 0);
