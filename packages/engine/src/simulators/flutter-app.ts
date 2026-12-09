import { readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { bundleIdFromProject } from './ios-bundle-id';
import type { MobileApp } from './mobile-apps';

const hasFlutterSdk = (pubspec: string): boolean =>
  pubspec
    .split('\n')
    .some((line) => line.replaceAll(/\s/gu, '') === 'sdk:flutter');

// A Flutter app: pubspec.yaml names the Flutter SDK and ios/Runner.xcodeproj holds the bundle id.
export async function flutterAppIn(
  folder: string,
): Promise<MobileApp | undefined> {
  const pubspec = await readFile(join(folder, 'pubspec.yaml'), 'utf8').catch(
    () => '',
  );

  if (!hasFlutterSdk(pubspec)) return undefined;

  const inside = await readdir(join(folder, 'ios')).catch(() => []);

  for (const entry of inside
    .filter((name) => name.endsWith('.xcodeproj'))
    .sort()) {
    const text = await readFile(
      join(folder, 'ios', entry, 'project.pbxproj'),
      'utf8',
    ).catch(() => '');

    const stem = entry.replace(/\.xcodeproj$/u, '');
    const id = bundleIdFromProject(text, stem);

    if (id !== undefined)
      return {
        kind: 'flutter',
        folder,
        bundleId: id,
        slug: basename(folder),
        devClient: true,
        scripts: {},
      };
  }

  return undefined;
}
