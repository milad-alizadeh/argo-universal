import { access, readdir, readFile, realpath } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { z } from 'zod';
import { expoAppIdentity } from './expo-app-identity';
import { flutterAppIn } from './flutter-app';
import { bundleIdFromProject, bundleIdPattern } from './ios-bundle-id';
import { runAppFolders } from './run-app-folders';
import { appFolders } from './workspace-folders';

export const reactNative = 'react-native';

export const flutter = 'flutter';

const bundleId = z.string().regex(bundleIdPattern);

// An Expo app's iOS bundle id and slug, from its app.json.
const AppJson = z.object({
  expo: z.object({
    slug: z
      .string()
      .regex(/^[A-Za-z0-9._-]+$/u)
      .optional(),
    ios: z.object({ bundleIdentifier: bundleId }),
  }),
});

const Manifest = z.object({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
});

export interface MobileApp {
  kind: 'expo' | typeof reactNative | typeof flutter;
  folder: string;
  bundleId: string;
  slug: string;
  devClient: boolean;
  scripts: Record<string, string>;
}

async function readJson<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
): Promise<z.output<Schema> | undefined> {
  const text = await readFile(path, 'utf8').catch(() => '');

  try {
    const parsed = schema.safeParse(JSON.parse(text));

    return parsed.success ? parsed.data : undefined;
  } catch {
    // A file that is missing or is not JSON names no app.
    return undefined;
  }
}

const exists = async (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false,
  );

const expoConfigMarkers = [
  'app.config.ts',
  'app.config.js',
  'app.config.mjs',
  'app.json',
] as const;

const hasExpoAppConfig = async (folder: string): Promise<boolean> =>
  (
    await Promise.all(
      expoConfigMarkers.map((name) => exists(join(folder, name))),
    )
  ).some(Boolean);

async function expoAppIn(folder: string): Promise<MobileApp | undefined> {
  const fromJson = await readJson(join(folder, 'app.json'), AppJson);
  const hasMarkers = (await hasExpoAppConfig(folder)) || fromJson !== undefined;

  if (!hasMarkers) return undefined;

  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  const identity =
    expoAppIdentity(folder) ??
    (fromJson
      ? {
          bundleId: fromJson.expo.ios.bundleIdentifier,
          slug: fromJson.expo.slug ?? basename(folder),
        }
      : undefined);

  if (!identity) return undefined;

  return {
    kind: 'expo',
    folder,
    bundleId: identity.bundleId,
    slug: identity.slug,
    devClient: [manifest?.dependencies, manifest?.devDependencies].some(
      (group) => group !== undefined && 'expo-dev-client' in group,
    ),
    scripts: manifest?.scripts ?? {},
  };
}

// A bare React Native app: react-native in its package.json and an Xcode project that names a bundle id.
async function reactNativeAppIn(
  folder: string,
): Promise<MobileApp | undefined> {
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  if (
    !manifest ||
    ![manifest.dependencies, manifest.devDependencies].some(
      (group) => group !== undefined && reactNative in group,
    )
  )
    return undefined;

  const inside = await readdir(join(folder, 'ios')).catch(() => []);

  for (const entry of inside
    .filter((name) => name.endsWith('.xcodeproj') && name !== 'Pods.xcodeproj')
    .sort()) {
    const text = await readFile(
      join(folder, 'ios', entry, 'project.pbxproj'),
      'utf8',
    ).catch(() => '');

    const id = bundleIdFromProject(text, entry.replace(/\.xcodeproj$/u, ''));

    if (id !== undefined)
      return {
        kind: reactNative,
        folder,
        bundleId: id,
        slug: basename(folder),
        devClient: true,
        scripts: manifest.scripts ?? {},
      };
  }

  return undefined;
}

// An Expo app first, since an Expo app that has made its ios folder is still run through Expo.
const appIn = async (folder: string): Promise<MobileApp | undefined> =>
  (await expoAppIn(folder)) ??
  (await flutterAppIn(folder)) ??
  reactNativeAppIn(folder);

// An app folder that links out of the Checkout is not the Checkout's app.
async function inside(
  real: string,
  app: MobileApp | undefined,
): Promise<MobileApp | undefined> {
  if (!app) return undefined;

  const path = await realpath(app.folder).catch(() => '');

  return path === real || path.startsWith(`${real}${sep}`) ? app : undefined;
}

// The apps in the folders a Checkout keeps them: its root, `apps`, its workspaces, and `.argo/run.json` app roots.
export async function mobileApps(checkoutPath: string): Promise<MobileApp[]> {
  const fromWorkspaces = await appFolders(checkoutPath);
  const fromRuns = await runAppFolders(checkoutPath);
  const folders = [...new Set([...fromWorkspaces, ...fromRuns])];
  const found = await Promise.all(folders.map(appIn));
  const real = await realpath(checkoutPath).catch(() => checkoutPath);
  const contained = await Promise.all(found.map((app) => inside(real, app)));

  const byFolder = new Map(
    contained.flatMap((app) => (app ? [[resolve(app.folder), app]] : [])),
  );

  return [...byFolder.values()];
}
