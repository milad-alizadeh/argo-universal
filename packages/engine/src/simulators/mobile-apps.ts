import { readdir, readFile, realpath } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';
import { z } from 'zod';
import { bundleIdFromProject, bundleIdPattern } from './ios-bundle-id';
import { appFolders } from './workspace-folders';

export const reactNative = 'react-native';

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
  kind: 'expo' | typeof reactNative;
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

async function expoAppIn(folder: string): Promise<MobileApp | undefined> {
  const app = await readJson(join(folder, 'app.json'), AppJson);

  if (!app) return undefined;
  const manifest = await readJson(join(folder, 'package.json'), Manifest);

  return {
    kind: 'expo',
    folder,
    bundleId: app.expo.ios.bundleIdentifier,
    slug: app.expo.slug ?? basename(folder),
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
  (await expoAppIn(folder)) ?? reactNativeAppIn(folder);

// The apps in the folders a Checkout keeps them: its root, `apps`, and its workspaces.
export async function mobileApps(checkoutPath: string): Promise<MobileApp[]> {
  const folders = await appFolders(checkoutPath);
  const found = await Promise.all(folders.map(appIn));
  const real = await realpath(checkoutPath).catch(() => checkoutPath);

  const contained = await Promise.all(
    found.map(async (app) => {
      if (!app) return void 0;
      const path = await realpath(app.folder).catch(() => '');

      // An app folder that links out of the Checkout is not the Checkout's app.
      return path === real || path.startsWith(`${real}${sep}`)
        ? app
        : undefined;
    }),
  );

  return contained.filter((app): app is MobileApp => app !== undefined);
}
