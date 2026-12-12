import type { FileDiff } from '#features/feed';
import type { ChangesImages, FileImages } from '../../view/changes-images';
import type {
  ChangedFile,
  ChangesViewProps,
} from '../../view/changes-view-props';

const noop = (): void => {};

const base = {
  comparison: { kind: 'main' } as const,
  mainBranch: 'main',
  branches: { names: ['main'] },
  onComparisonChange: noop,
  onLoadDiff: noop,
  viewed: [],
  onViewedChange: noop,
};

const addedLine = { kind: 'added', number: 1, text: '# Guide' } as const;

// A file the Server reports as moved, with the old path it had.
export const renamedFile = {
  ...base,
  files: [
    {
      path: 'docs/guides/new-name.md',
      oldPath: 'src/old-name.md',
      operation: 'move',
      added: 1,
      removed: 0,
    },
  ],
  diffs: {
    'docs/guides/new-name.md': {
      pages: [[{ header: '@@ -0,0 +1 @@', lines: [addedLine] }]],
    },
  },
} satisfies ChangesViewProps;

// Git reports no line counts for a binary file, so there is no text to draw.
export const binaryFile = {
  ...base,
  files: [
    {
      path: 'assets/logo.png',
      operation: 'modify',
      added: 0,
      removed: 0,
      binary: true,
    },
  ],
  diffs: { 'assets/logo.png': { pages: [[]] } },
} satisfies ChangesViewProps;

// Git counts no lines for either, so only the operation says they are gone.
export const deletedFiles = {
  ...base,
  files: [
    {
      path: '.playwright-mcp/page.yml',
      operation: 'delete',
      added: 0,
      removed: 0,
    },
    {
      path: '.playwright-mcp/page.png',
      operation: 'delete',
      added: 0,
      removed: 0,
      binary: true,
    },
  ],
  diffs: {
    '.playwright-mcp/page.yml': { pages: [[]] },
    '.playwright-mcp/page.png': { pages: [[]] },
  },
} satisfies ChangesViewProps;

// One spinner shows while the first diff pages are on their way.
export const loadingDiffs = {
  ...base,
  files: ['src/app.ts', 'src/list.ts', 'src/row.ts'].map((path) => ({
    path,
    operation: 'modify' as const,
    added: 4,
    removed: 2,
  })),
  diffs: {
    'src/app.ts': { pages: [], loading: true },
    'src/list.ts': { pages: [], loading: true },
    'src/row.ts': { pages: [], loading: true },
  },
} satisfies ChangesViewProps;

const manyPaths = [
  'packages/client/src/features/changes/components/changes-files/changes-file-list.tsx',
  'src/list.ts',
  'src/row.ts',
  'src/cell.ts',
];

const changedLines = Array.from({ length: 8 }, (_, index) => ({
  kind: 'added' as const,
  number: index + 1,
  text: `export const value${index + 1} = ${index + 1};`,
}));

// Enough files and lines to scroll, so each header sticks and then gives way to the next.
export const manyFiles = {
  ...base,
  files: manyPaths.map((path) => ({
    path,
    operation: 'modify' as const,
    added: changedLines.length,
    removed: 0,
  })),
  diffs: Object.fromEntries(
    manyPaths.map((path) => [
      path,
      { pages: [[{ header: '@@ -0,0 +1,8 @@', lines: changedLines }]] },
    ]),
  ),
} satisfies ChangesViewProps;

const svgUri = (size: number, body: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 200 200">${body}</svg>`,
  )}`;

// A logo on a clear ground, before and after a redraw, so the checkerboard shows round each.
const oldLogo = {
  uri: svgUri(
    512,
    '<circle cx="100" cy="100" r="92" fill="#2F55D4"/><path d="M100 46L150 140H50Z" fill="#fff"/>',
  ),
  bytes: 18_412,
};

const newLogo = {
  uri: svgUri(
    1024,
    '<circle cx="100" cy="100" r="92" fill="#F0A73A"/><path d="M100 40L156 146H44Z" fill="#1F1A10"/>',
  ),
  bytes: 41_204,
};

const oldIcon = {
  uri: svgUri(
    24,
    '<path d="M25 96L170 33L117 175L96 112Z" fill="none" stroke="#0A0A0A" stroke-width="13" stroke-linejoin="round"/>',
  ),
  bytes: 812,
};

const newIcon = {
  uri: svgUri(
    24,
    '<path d="M25 96L170 33L117 175L96 112Z" fill="#0A0A0A" stroke="#0A0A0A" stroke-width="13" stroke-linejoin="round"/>',
  ),
  bytes: 1_104,
};

type Images = Readonly<Record<string, FileImages | null>>;

const imagesOf = (images: Images): ChangesImages => ({
  useFileImages: (path) => images[path],
});

const binary = (
  path: string,
  operation: 'add' | 'delete' | 'modify',
): ChangedFile => ({ path, operation, added: 0, removed: 0, binary: true });

const noLines = { pages: [[]] };

// A modified image: the branch's version and the Checkout's, side by side, or stacked on a phone.
export const modifiedImage = {
  ...base,
  files: [binary('assets/logo.png', 'modify')],
  diffs: { 'assets/logo.png': noLines },
  images: imagesOf({ 'assets/logo.png': { old: oldLogo, new: newLogo } }),
} satisfies ChangesViewProps;

// A new image has only the Checkout's side.
export const addedImage = {
  ...base,
  files: [binary('assets/hero.png', 'add')],
  diffs: { 'assets/hero.png': noLines },
  images: imagesOf({ 'assets/hero.png': { old: null, new: newLogo } }),
} satisfies ChangesViewProps;

// A deleted image has only the branch's side.
export const removedImage = {
  ...base,
  files: [binary('assets/splash.png', 'delete')],
  diffs: { 'assets/splash.png': noLines },
  images: imagesOf({ 'assets/splash.png': { old: oldLogo, new: null } }),
} satisfies ChangesViewProps;

const svgHunks: FileDiff['hunks'] = [
  {
    header: '@@ -1,3 +1,4 @@',
    lines: [
      { kind: 'context', number: 1, text: '<svg viewBox="0 0 24 24">' },
      {
        kind: 'removed',
        number: 2,
        text: '  <path d="M3 11.5L20.5 4L14 21Z" fill="none"/>',
      },
      {
        kind: 'added',
        number: 2,
        text: '  <path d="M3 11.5L20.5 4L14 21Z" fill="currentColor"/>',
      },
      {
        kind: 'added',
        number: 3,
        text: '  <path d="M11.5 13.5L20.5 4" stroke="white"/>',
      },
      { kind: 'context', number: 4, text: '</svg>' },
    ],
  },
];

// An SVG is drawn by default; its header switches to its lines.
export const svgImage = {
  ...base,
  comparison: { kind: 'uncommitted' } as const,
  files: [
    {
      path: 'assets/icons/send.svg',
      operation: 'modify',
      added: 2,
      removed: 1,
    },
  ],
  diffs: { 'assets/icons/send.svg': { pages: [svgHunks] } },
  images: imagesOf({ 'assets/icons/send.svg': { old: oldIcon, new: newIcon } }),
} satisfies ChangesViewProps;

// The Server would not read it, too large or not an image after all: today's binary row stays.
export const unreadableImage = {
  ...base,
  files: [binary('assets/hero@3x.png', 'modify')],
  diffs: { 'assets/hero@3x.png': noLines },
  images: imagesOf({ 'assets/hero@3x.png': null }),
} satisfies ChangesViewProps;

// The Device cannot decode either side, as a HEIC on the web: today's binary row stays.
export const undecodableImage = {
  ...base,
  files: [binary('assets/photo.heic', 'modify')],
  diffs: { 'assets/photo.heic': noLines },
  images: imagesOf({
    'assets/photo.heic': {
      old: { uri: 'data:image/heic;base64,AAAA', bytes: 2_048_000 },
      new: { uri: 'data:image/heic;base64,AAAB', bytes: 2_101_000 },
    },
  }),
} satisfies ChangesViewProps;

// A modified image whose old side the Server would not read: drawing only the new side would read as an added file.
export const halfReadImage = {
  ...base,
  files: [binary('assets/banner.png', 'modify')],
  diffs: { 'assets/banner.png': noLines },
  images: imagesOf({ 'assets/banner.png': { old: null, new: newLogo } }),
} satisfies ChangesViewProps;
