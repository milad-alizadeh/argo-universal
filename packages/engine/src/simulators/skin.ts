import { join } from 'node:path';
import type { SimulatorSkin } from '@repo/contracts';
import { z } from 'zod';
import {
  chromeFolder,
  chromeRoot,
  deviceKitRoot,
  isInside,
  parseChrome,
  safeName,
  type Chrome,
} from './skin-chrome';
import {
  skinLayout,
  type Placement,
  type Size,
  type SkinLayout,
} from './skin-layout';

// The folders a device type's profile may be read from: the system's, and the one inside the selected Xcode.
const profileRoots = (developerDir: string): string[] => [
  '/Library/Developer/CoreSimulator/Profiles/DeviceTypes',
  join(
    developerDir,
    'Platforms/iPhoneOS.platform/Library/Developer/CoreSimulator/Profiles/DeviceTypes',
  ),
];

const pixelsPerPoint = 3;

interface DeviceType {
  bundlePath: string;
  modelIdentifier: string;
}

// What the Server asks of the local Xcode install and the Mac to draw a skin. A test supplies a fake one.
export interface SkinHost {
  // The device's type: its profile folder and model, as `simctl` lists them.
  deviceType: (udid: string) => Promise<DeviceType | undefined>;
  // The folder holding Xcode's developer tools, to find the profile folders.
  developerDir: () => Promise<string>;
  readText: (path: string) => Promise<string>;
  // The path with every link followed; rejects when there is none.
  realPath: (path: string) => Promise<string>;
  // A property list read as the shape asked for, or nothing when it is not that shape.
  readPlist: <T>(path: string, schema: z.ZodType<T>) => Promise<T | undefined>;
  // A PDF's size in points.
  pdfSize: (path: string) => Promise<Size | undefined>;
  // Draws the placed PDFs into one transparent PNG, `scale` pixels to a point.
  draw: (
    plan: Pick<SkinLayout, 'width' | 'height' | 'placements'>,
    scale: number,
  ) => Promise<Uint8Array>;
}

const Profile = z.object({
  chromeIdentifier: z.string().optional(),
});

const Capabilities = z.object({
  capabilities: z.object({
    ScreenDimensionsCapability: z.object({
      'main-screen-width': z.number().positive(),
      'main-screen-height': z.number().positive(),
      'main-screen-scale': z.number().positive(),
    }),
  }),
});

const ChromeMap = z.record(
  z.string(),
  z.object({ ChromeIdentifier: z.string().optional() }),
);

// The chrome the device type names: by its profile, else by the chrome map for its model.
async function chromeIdentifierOf(
  host: SkinHost,
  resources: string,
  type: DeviceType,
): Promise<string | undefined> {
  const profile = await host.readPlist(
    join(resources, 'profile.plist'),
    Profile,
  );

  if (profile?.chromeIdentifier) return profile.chromeIdentifier;

  const map = await host.readPlist(
    join(deviceKitRoot, 'chrome_map.plist'),
    ChromeMap,
  );

  return map?.[type.modelIdentifier]?.ChromeIdentifier;
}

const artworkOf = (chrome: Chrome): string[] =>
  [
    ...Object.values(chrome.images).filter(
      (value): value is string => typeof value === 'string',
    ),
    ...chrome.inputs.flatMap(({ image }) => (image ? [image] : [])),
  ].flatMap((name) => safeName(name) ?? []);

// The size of every piece of artwork the chrome names, read from the PDFs.
async function artworkSizes(
  host: SkinHost,
  chrome: Chrome,
  files: string,
): Promise<Map<string, Size>> {
  const sizes = new Map<string, Size>();

  await Promise.all(
    new Set(artworkOf(chrome)).values().map(async (name) => {
      const size = await host.pdfSize(join(files, `${name}.pdf`));

      if (size) sizes.set(name, size);
    }),
  );

  return sizes;
}

// The path with its links followed, when that lands inside one of the roots, which links are followed too.
async function insideRoots(
  host: SkinHost,
  roots: string[],
  path: string,
): Promise<string | null> {
  const real = await host.realPath(path).catch(() => null);

  const realRoots = await Promise.all(
    roots.map((root) => host.realPath(root).catch(() => root)),
  );

  return real && realRoots.some((root) => isInside(root, real)) ? real : null;
}

// The device's screen in points: its pixels over its scale.
async function screenOf(
  host: SkinHost,
  resources: string,
): Promise<Size | undefined> {
  const capabilities = await host.readPlist(
    join(resources, 'capabilities.plist'),
    Capabilities,
  );

  const display = capabilities?.capabilities.ScreenDimensionsCapability;

  return display
    ? {
        width: display['main-screen-width'] / display['main-screen-scale'],
        height: display['main-screen-height'] / display['main-screen-scale'],
      }
    : undefined;
}

// The device type's chrome and screen size, when its profile names a chrome Apple ships and the files read.
async function chromeOf(
  host: SkinHost,
  type: DeviceType,
): Promise<{ chrome: Chrome; screen: Size; files: string } | undefined> {
  const bundle = await insideRoots(
    host,
    profileRoots(await host.developerDir()),
    type.bundlePath,
  );

  if (!bundle) return undefined;

  const resources = join(bundle, 'Contents/Resources');
  const identifier = await chromeIdentifierOf(host, resources, type);
  const folder = identifier ? chromeFolder(identifier) : undefined;

  const files = folder
    ? await insideRoots(host, [chromeRoot], join(folder, 'Contents/Resources'))
    : null;

  if (!files) return undefined;

  const chrome = parseChrome(await host.readText(join(files, 'chrome.json')));

  const screen = await screenOf(host, resources);

  return chrome && screen && chrome.identifier === identifier
    ? { chrome, files, screen }
    : undefined;
}

const inFolder = (files: string, placements: Placement[]): Placement[] =>
  placements.map((placement) => ({
    ...placement,
    file: join(files, `${placement.file}.pdf`),
  }));

/*
 * The chrome Simulator.app draws round a device, from the local Xcode: the device type names its chrome, the chrome names its
 * artwork, and every path is checked to stay inside Apple's own folders. Null for anything missing or malformed; the
 * plain frame is drawn then.
 */
async function drawSkin(
  host: SkinHost,
  type: DeviceType,
): Promise<SimulatorSkin | null> {
  const found = await chromeOf(host, type);

  if (!found) return null;

  const sizes = await artworkSizes(host, found.chrome, found.files);

  const layout = skinLayout(found.chrome, found.screen, (name) =>
    sizes.get(name),
  );

  if (!layout) return null;

  const png = await host.draw(
    { ...layout, placements: inFolder(found.files, layout.placements) },
    pixelsPerPoint,
  );

  return {
    image: `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
    width: layout.width,
    height: layout.height,
    screen: layout.screen,
  };
}

// One drawing per device type for as long as the Server runs; a failure or no skin is forgotten so the next ask tries again.
const drawings = new WeakMap<
  SkinHost,
  Map<string, Promise<SimulatorSkin | null>>
>();

export async function resolveSkin(
  host: SkinHost,
  udid: string,
): Promise<SimulatorSkin | null> {
  const type = await host.deviceType(udid);

  if (!type) return null;

  const known = drawings.get(host) ?? new Map();
  const drawing = known.get(type.bundlePath) ?? drawSkin(host, type);

  drawings.set(host, known.set(type.bundlePath, drawing));

  const skin = await drawing.catch((error: Error) => {
    known.delete(type.bundlePath);

    throw error;
  });

  if (!skin) known.delete(type.bundlePath);

  return skin;
}
