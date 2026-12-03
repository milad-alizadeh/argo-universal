import { describe, expect, it } from 'vitest';
import { resolveSkin, type SkinHost } from './skin';
import { chromeFolder, isInside, parseChrome } from './skin-chrome';
import { skinLayout, type Size } from './skin-layout';

// Invented numbers and names: no Apple artwork or metadata is copied into a test.
const phoneId = 'com.apple.dt.devicekit.chrome.phone99';

const chromeFile =
  '/Library/Developer/DeviceKit/Chrome/phone99.devicechrome/Contents/Resources/chrome.json';

const profiles = '/Library/Developer/CoreSimulator/Profiles/DeviceTypes';

const phoneBundle = `${profiles}/Phone.simdevicetype`;

const profilePlist = `${phoneBundle}/Contents/Resources/profile.plist`;

const compositeChrome = JSON.stringify({
  identifier: phoneId,
  images: {
    composite: 'Body',
    sizing: { leftWidth: 18, rightWidth: 18, topHeight: 18, bottomHeight: 18 },
    devicePadding: { top: 0, left: 9, bottom: 0, right: 9 },
  },
  paths: { simpleOutsideBorder: { cornerRadiusX: 80 } },
  inputs: [
    {
      image: 'Side',
      anchor: 'left',
      align: 'leading',
      offsets: { normal: { x: 8, y: 160 } },
    },
    {
      image: 'Power',
      anchor: 'right',
      align: 'leading',
      offsets: { normal: { x: -8, y: 260 } },
    },
  ],
});

const slicedChrome = JSON.stringify({
  identifier: 'com.apple.dt.devicekit.chrome.tablet99',
  images: {
    topLeft: 'TL',
    top: 'T',
    topRight: 'TR',
    right: 'R',
    bottomRight: 'BR',
    bottom: 'B',
    bottomLeft: 'BL',
    left: 'L',
    sizing: { leftWidth: 40, rightWidth: 40, topHeight: 40, bottomHeight: 40 },
    devicePadding: { top: 10, left: 0, bottom: 0, right: 10 },
  },
  paths: { simpleOutsideBorder: { cornerRadiusX: 70 } },
  inputs: [
    {
      image: 'Key',
      anchor: 'top',
      align: 'trailing',
      offsets: { normal: { x: -50, y: 8 } },
    },
  ],
});

const corner = { width: 96, height: 96 };

const sizes = new Map<string, Size>([
  ['Body', { width: 436, height: 908 }],
  ['Side', { width: 16, height: 64 }],
  ['Power', { width: 16, height: 100 }],
  ['TL', corner],
  ['TR', corner],
  ['BL', corner],
  ['BR', corner],
  ['T', { width: 2, height: 96 }],
  ['B', { width: 2, height: 96 }],
  ['L', { width: 96, height: 2 }],
  ['R', { width: 96, height: 2 }],
  ['Key', { width: 60, height: 16 }],
]);

const sizeOf = (name: string): Size | undefined => sizes.get(name);

const phoneScreen = { width: 402, height: 874 };

const chromeOf = (
  text: string,
): NonNullable<ReturnType<typeof parseChrome>> => {
  const chrome = parseChrome(text);

  if (!chrome) throw new Error('Expected a chrome');

  return chrome;
};

describe('parsing a chrome file', () => {
  it('keeps what is drawn and ignores the rest', () => {
    const chrome = parseChrome(compositeChrome);

    expect(chrome?.images.composite).toBe('Body');
    expect(chrome?.inputs).toHaveLength(2);
  });

  it('gives nothing for json or a shape that is not a chrome', () => {
    expect(parseChrome('{ nope')).toBeUndefined();
    expect(parseChrome('[]')).toBeUndefined();
    expect(parseChrome('{"identifier":"x","images":{}}')).toBeUndefined();
  });
});

describe('the screen rectangle', () => {
  it('centres the screen in a composite and pads it for the buttons', () => {
    const layout = skinLayout(chromeOf(compositeChrome), phoneScreen, sizeOf);

    expect(layout?.width).toBe(454);
    expect(layout?.height).toBe(908);
    // 17 points of bezel a side, after the 9 points of padding; the radius loses that bezel.
    expect(layout?.screen).toEqual({
      x: 26,
      y: 17,
      ...phoneScreen,
      cornerRadius: 63,
    });
  });

  it('puts buttons behind the body, from the edge they are anchored to', () => {
    const placements =
      skinLayout(chromeOf(compositeChrome), phoneScreen, sizeOf)?.placements ??
      [];

    expect(placements.map(({ file }) => file)).toEqual([
      'Side',
      'Power',
      'Body',
    ]);
    expect(placements[0]).toMatchObject({ x: 8, y: 160 });
    // A right button's outer edge sits 8 points in from the right: 454 - 8 - 16.
    expect(placements[1]).toMatchObject({ x: 430, y: 260 });
    expect(placements[2]).toMatchObject({ x: 9, y: 0 });
  });

  it('wraps nine pieces round the screen and sizes them from the device', () => {
    const screen = { width: 1032, height: 1376 };
    const layout = skinLayout(chromeOf(slicedChrome), screen, sizeOf);

    expect(layout).toMatchObject({ width: 1122, height: 1466 });
    expect(layout?.screen).toEqual({
      x: 40,
      y: 50,
      ...screen,
      cornerRadius: 30,
    });
    expect(layout?.placements.find(({ file }) => file === 'T')).toEqual({
      file: 'T',
      x: 96,
      y: 10,
      width: 1112 - 192,
      height: 96,
    });
    // A trailing button on the top edge is placed from the right end of the whole picture.
    expect(layout?.placements[0]).toMatchObject({
      file: 'Key',
      x: 1122 - 50 - 60,
      y: 8,
    });
  });

  it('draws nothing when a piece of artwork is missing', () => {
    expect(
      skinLayout(chromeOf(slicedChrome), { width: 100, height: 100 }, (name) =>
        name === 'TL' ? undefined : sizes.get(name),
      ),
    ).toBeUndefined();
  });
});

describe('where files may be read from', () => {
  it('only names a chrome folder for an identifier Apple names', () => {
    expect(chromeFolder('com.apple.dt.devicekit.chrome.phone11')).toBe(
      '/Library/Developer/DeviceKit/Chrome/phone11.devicechrome',
    );
    expect(
      chromeFolder('com.apple.dt.devicekit.chrome.../../etc'),
    ).toBeUndefined();
    expect(chromeFolder('../../etc/passwd')).toBeUndefined();
  });

  it('keeps a path inside its root', () => {
    expect(isInside('/a/b', '/a/b/c')).toBe(true);
    expect(isInside('/a/b', '/a/b/../c')).toBe(false);
    expect(isInside('/a/b', '/a/bc')).toBe(false);
  });
});

interface Disk {
  texts?: Record<string, string>;
  plists?: [string, object][];
  bundlePath?: string;
  // Where a link points, by the path that is a link.
  links?: [string, string][];
  // Reading the chrome file fails this many times before it works.
  failures?: number;
}

// A fake disk of one iPhone: texts and property lists, keyed by path.
function fakeHost(disk: Disk = {}): SkinHost & { drawn: object[] } {
  const bundle = disk.bundlePath ?? phoneBundle;

  const texts = new Map(
    Object.entries({ [chromeFile]: compositeChrome, ...disk.texts }),
  );

  const plists = new Map<string, object>([
    [
      `${bundle}/Contents/Resources/profile.plist`,
      { chromeIdentifier: phoneId },
    ],
    [
      `${bundle}/Contents/Resources/capabilities.plist`,
      {
        capabilities: {
          ScreenDimensionsCapability: {
            'main-screen-width': 1206,
            'main-screen-height': 2622,
            'main-screen-scale': 3,
          },
        },
      },
    ],
    ...(disk.plists ?? []),
  ]);

  const drawn: object[] = [];
  const links = new Map(disk.links);
  let failures = disk.failures ?? 0;

  return {
    drawn,
    deviceType: (udid) =>
      Promise.resolve(
        udid === 'A'
          ? { bundlePath: bundle, modelIdentifier: 'iPhone99,1' }
          : undefined,
      ),
    developerDir: () =>
      Promise.resolve('/Applications/Xcode.app/Contents/Developer'),
    readText: (path) => {
      const text = texts.get(path);

      if (failures > 0) {
        failures -= 1;

        return Promise.reject(new Error('disk is busy'));
      }

      return text === undefined
        ? Promise.reject(new Error(`no file ${path}`))
        : Promise.resolve(text);
    },
    realPath: (path) => Promise.resolve(links.get(path) ?? path),
    readPlist: (path, schema) =>
      Promise.resolve(schema.safeParse(plists.get(path)).data),
    pdfSize: (path) =>
      Promise.resolve(
        sizes.get(path.split('/').at(-1)?.replace('.pdf', '') ?? ''),
      ),
    draw: (layout) => {
      drawn.push(layout);

      return Promise.resolve(new Uint8Array([1, 2, 3]));
    },
  };
}

describe('resolving a device skin', () => {
  it('draws the chrome the device type names, from the files beside it', async () => {
    const host = fakeHost();
    const skin = await resolveSkin(host, 'A');

    expect(skin).toMatchObject({
      image: 'data:image/png;base64,AQID',
      width: 454,
      height: 908,
      screen: { x: 26, y: 17, ...phoneScreen },
    });
    expect(JSON.stringify(host.drawn)).toContain(
      '/Library/Developer/DeviceKit/Chrome/phone99.devicechrome/Contents/Resources/Body.pdf',
    );
  });

  it('falls back to the chrome map when the profile names none', async () => {
    const host = fakeHost({
      plists: [
        [profilePlist, {}],
        [
          '/Library/Developer/DeviceKit/chrome_map.plist',
          { 'iPhone99,1': { ChromeIdentifier: phoneId } },
        ],
      ],
    });

    expect(await resolveSkin(host, 'A')).not.toBeNull();
  });

  it('gives nothing for an unknown device, a malformed chrome file or a profile that names no chrome', async () => {
    expect(await resolveSkin(fakeHost(), 'unknown')).toBeNull();
    expect(
      await resolveSkin(fakeHost({ texts: { [chromeFile]: '{ nope' } }), 'A'),
    ).toBeNull();
    expect(
      await resolveSkin(fakeHost({ plists: [[profilePlist, {}]] }), 'A'),
    ).toBeNull();
  });

  it('refuses a device type outside the profile folders', async () => {
    const outside = fakeHost({ bundlePath: '/opt/evil.simdevicetype' });

    const climbing = fakeHost({
      bundlePath: `${profiles}/../../../../opt/evil`,
    });

    expect(await resolveSkin(outside, 'A')).toBeNull();
    expect(await resolveSkin(climbing, 'A')).toBeNull();
  });

  it('refuses a chrome whose identifier names a path', async () => {
    const host = fakeHost({
      plists: [
        [
          profilePlist,
          {
            chromeIdentifier: 'com.apple.dt.devicekit.chrome.x/../../../../opt',
          },
        ],
      ],
    });

    expect(await resolveSkin(host, 'A')).toBeNull();
  });

  it('refuses a link that leads out of the profile or chrome folders', async () => {
    const bundleLink = fakeHost({
      links: [[phoneBundle, '/opt/evil.simdevicetype']],
    });

    const chromeLink = fakeHost({
      links: [
        [
          '/Library/Developer/DeviceKit/Chrome/phone99.devicechrome/Contents/Resources',
          '/opt/chrome',
        ],
      ],
    });

    expect(await resolveSkin(bundleLink, 'A')).toBeNull();
    expect(await resolveSkin(chromeLink, 'A')).toBeNull();
  });

  it('never reads artwork a chrome file names with a path', async () => {
    const traversal = compositeChrome.replace('"Body"', '"../../x"');
    const host = fakeHost({ texts: { [chromeFile]: traversal } });

    expect(await resolveSkin(host, 'A')).toBeNull();
    expect(host.drawn).toHaveLength(0);
  });

  it('draws a device type once, and forgets a failure', async () => {
    const host = fakeHost();

    await resolveSkin(host, 'A');
    await resolveSkin(host, 'A');
    expect(host.drawn).toHaveLength(1);

    const flaky = fakeHost({ failures: 1 });

    await expect(resolveSkin(flaky, 'A')).rejects.toThrow('disk is busy');
    expect(await resolveSkin(flaky, 'A')).not.toBeNull();
    expect(flaky.drawn).toHaveLength(1);
  });
});
