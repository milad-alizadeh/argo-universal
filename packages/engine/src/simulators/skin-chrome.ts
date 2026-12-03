import { join } from 'node:path';
import { z } from 'zod';

export const chromeRoot = '/Library/Developer/DeviceKit/Chrome';

export const deviceKitRoot = '/Library/Developer/DeviceKit';

const chromeIdentifier = /^com\.apple\.dt\.devicekit\.chrome\.[A-Za-z0-9]+$/u;

// An artwork name from a chrome file is a plain file name, never a path.
const artworkName = /^[A-Za-z0-9][A-Za-z0-9 ._+-]*$/u;

const number = z.number().finite();

const Offset = z.object({ x: number, y: number });

const Padding = z.object({
  top: number,
  left: number,
  bottom: number,
  right: number,
});

const Input = z.object({
  image: z.string().optional(),
  onTop: z.boolean().default(false),
  anchor: z.enum(['left', 'right', 'top', 'bottom']).optional(),
  align: z.enum(['leading', 'trailing']).default('leading'),
  offsets: z.object({ normal: Offset }).optional(),
});

// Apple's `chrome.json`: only what the Server draws. Anything else in the file is ignored.
const Chrome = z.object({
  identifier: z.string(),
  images: z.object({
    topLeft: z.string().optional(),
    top: z.string().optional(),
    topRight: z.string().optional(),
    right: z.string().optional(),
    bottomRight: z.string().optional(),
    bottom: z.string().optional(),
    bottomLeft: z.string().optional(),
    left: z.string().optional(),
    composite: z.string().optional(),
    sizing: z.object({
      leftWidth: number,
      rightWidth: number,
      topHeight: number,
      bottomHeight: number,
    }),
    devicePadding: Padding.default({ top: 0, left: 0, bottom: 0, right: 0 }),
  }),
  paths: z
    .object({ simpleOutsideBorder: z.object({ cornerRadiusX: number }) })
    .optional(),
  inputs: z.array(Input).default([]),
});

export type Chrome = z.output<typeof Chrome>;

export type ChromeInput = z.output<typeof Input>;

// A chrome file that is not one Argo can draw is no chrome: the plain frame stands in.
export function parseChrome(text: string): Chrome | undefined {
  try {
    const parsed = Chrome.safeParse(JSON.parse(text));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

// The artwork name when it is a plain file name.
export const safeName = (name: string | undefined): string | undefined =>
  name !== undefined && artworkName.test(name) ? name : undefined;

// The chrome folder of an identifier Apple names, or nothing for one that names anything else.
export const chromeFolder = (identifier: string): string | undefined =>
  chromeIdentifier.test(identifier)
    ? join(chromeRoot, `${identifier.split('.').at(-1)}.devicechrome`)
    : undefined;

// A path is inside a folder only when it is that folder or sits below it once resolved, so `..` never escapes.
export const isInside = (root: string, path: string): boolean => {
  const normal = join(path);

  return normal === root || normal.startsWith(`${root}/`);
};
