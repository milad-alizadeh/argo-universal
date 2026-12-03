import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { SkinHost } from './skin';

const execute = promisify(execFile);

const commandTimeoutMs = 15_000;

// Every command is ended after a while, so a stuck one leaves the plain frame, never a hung preview.
const run = (
  file: string,
  args: string[],
  options: { maxBuffer?: number } = {},
): Promise<{ stdout: string }> =>
  execute(file, args, {
    ...options,
    encoding: 'utf8',
    timeout: commandTimeoutMs,
    killSignal: 'SIGKILL',
  });

const maxBytes = 16_777_216;

const Devices = z.object({
  devices: z.record(
    z.string(),
    z.array(z.object({ udid: z.string(), deviceTypeIdentifier: z.string() })),
  ),
});

const DeviceTypes = z.object({
  devicetypes: z.array(
    z.object({
      identifier: z.string(),
      bundlePath: z.string(),
      modelIdentifier: z.string(),
    }),
  ),
});

// What `simctl` lists, as the shape asked for, or nothing when it is not that shape.
const simctlJson = async <T>(
  schema: z.ZodType<T>,
  ...args: string[]
): Promise<T | undefined> => {
  const { stdout } = await run('xcrun', ['simctl', ...args], {
    maxBuffer: maxBytes,
  });

  return schema.safeParse(JSON.parse(stdout)).data;
};

/*
 * Draws the placed PDFs with the JavaScript for Automation that every Mac has, through AppKit: no tool to install, and
 * the artwork stays vector until it is drawn at the size asked for. The plan arrives as JSON in the one argument.
 */
const drawScript = `
ObjC.import('AppKit');
function run(argv) {
  const plan = JSON.parse(argv[0]);
  const s = plan.scale;
  const w = Math.ceil(plan.width * s);
  const h = Math.ceil(plan.height * s);
  const bitmap = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
    null, w, h, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  $.NSGraphicsContext.setCurrentContext(
    $.NSGraphicsContext.graphicsContextWithBitmapImageRep(bitmap));
  for (const p of plan.placements) {
    const rep = $.NSPDFImageRep.imageRepWithData($.NSData.dataWithContentsOfFile(p.file));
    rep.drawInRect($.NSMakeRect(p.x * s, h - (p.y + p.height) * s, p.width * s, p.height * s));
  }
  const png = bitmap.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  png.writeToFileAtomically(plan.out, true);
}
`;

// The Server Device's Xcode and macOS, read-only except for one temporary picture.
export const skinHost: SkinHost = {
  deviceType: async (udid) => {
    const devices = await simctlJson(Devices, 'list', 'devices', '-j');

    const typeId = Object.values(devices?.devices ?? {})
      .flat()
      .find((device) => device.udid === udid)?.deviceTypeIdentifier;

    const types = await simctlJson(DeviceTypes, 'list', 'devicetypes', '-j');

    return types?.devicetypes.find(({ identifier }) => identifier === typeId);
  },
  developerDir: async () => (await run('xcode-select', ['-p'])).stdout.trim(),
  readText: (path) => readFile(path, 'utf8'),
  realPath: (path) => realpath(path),
  readPlist: async (path, schema) => {
    const { stdout } = await run('plutil', [
      '-convert',
      'json',
      '-o',
      '-',
      path,
    ]);

    return schema.safeParse(JSON.parse(stdout)).data;
  },
  pdfSize: async (path) => {
    const { stdout } = await run('sips', [
      '-g',
      'pixelWidth',
      '-g',
      'pixelHeight',
      path,
    ]);

    const width = /pixelWidth: ([\d.]+)/u.exec(stdout)?.[1];
    const height = /pixelHeight: ([\d.]+)/u.exec(stdout)?.[1];

    return width && height
      ? { width: Number(width), height: Number(height) }
      : undefined;
  },
  draw: async (layout, scale) => {
    const folder = await mkdtemp(join(tmpdir(), 'argo-skin-'));

    try {
      const out = join(folder, 'skin.png');

      await run('osascript', [
        '-l',
        'JavaScript',
        '-e',
        drawScript,
        JSON.stringify({ ...layout, scale, out }),
      ]);

      return await readFile(out);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  },
};
