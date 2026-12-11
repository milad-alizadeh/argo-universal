// How many leading bytes `sniffImageMime` needs to tell every format apart; an SVG may open with a long comment.
export const imageSniffBytes = 1024;

const hasBytesAt = (bytes: Buffer, offset: number, expected: Buffer): boolean =>
  bytes.subarray(offset, offset + expected.length).equals(expected);

const latin1 = (value: string): Buffer => Buffer.from(value, 'latin1');

const webpFormatOffset = 8;

const boxTypeOffset = 4;

const brandOffset = 8;

// An ISO base media file (AVIF, HEIC) names what it holds by the major brand after `ftyp`.
const hasBrand = (bytes: Buffer, brands: readonly string[]): boolean =>
  hasBytesAt(bytes, boxTypeOffset, latin1('ftyp')) &&
  brands.some((brand) => hasBytesAt(bytes, brandOffset, latin1(brand)));

const icoImagesOffset = 4;

const isIco = (bytes: Buffer): boolean =>
  hasBytesAt(bytes, 0, Buffer.from('00000100', 'hex')) &&
  bytes.length > icoImagesOffset + 1 &&
  bytes.readUInt16LE(icoImagesOffset) > 0;

const bmpInfoOffset = 14;

const bmpInfoSizeBytes = 4;

// The sizes of the BMP info headers Windows and OS/2 write, from the Windows BMP reference; "BM" alone opens plenty of text.
const bmpInfoSizes: ReadonlySet<number> = new Set(
  [
    'BITMAPCOREHEADER:12',
    'BITMAPINFOHEADER:40',
    'BITMAPV2INFOHEADER:52',
    'BITMAPV3INFOHEADER:56',
    'OS22XBITMAPHEADER:64',
    'BITMAPV4HEADER:108',
    'BITMAPV5HEADER:124',
  ].map((entry) => Number(entry.split(':')[1])),
);

const isBmp = (bytes: Buffer): boolean =>
  hasBytesAt(bytes, 0, latin1('BM')) &&
  bytes.length >= bmpInfoOffset + bmpInfoSizeBytes &&
  bmpInfoSizes.has(bytes.readUInt32LE(bmpInfoOffset));

// What may come before an SVG's root, after a byte order mark: white space, an XML declaration, comments and a doctype.
const svgPrologue: readonly RegExp[] = [
  /^\s+/,
  /^<\?xml[^>]*\?>/,
  /^<!--[\s\S]*?-->/,
  /^<!DOCTYPE\s+svg[^>]*>/i,
];

const svgRoot = /^<svg[\s/>]/i;

function isSvg(bytes: Buffer): boolean {
  let rest = bytes
    .subarray(0, imageSniffBytes)
    .toString('utf8')
    .replace(/^\uFEFF/, '');

  let part = svgPrologue.find((pattern) => pattern.test(rest));

  while (part) {
    rest = rest.replace(part, '');
    part = svgPrologue.find((pattern) => pattern.test(rest));
  }

  return svgRoot.test(rest);
}

const imageSignatures: [mime: string, matches: (bytes: Buffer) => boolean][] = [
  [
    'image/png',
    (bytes) => hasBytesAt(bytes, 0, Buffer.from('89504e47', 'hex')),
  ],
  ['image/jpeg', (bytes) => hasBytesAt(bytes, 0, Buffer.from('ffd8ff', 'hex'))],
  ['image/gif', (bytes) => hasBytesAt(bytes, 0, latin1('GIF8'))],
  [
    'image/webp',
    (bytes) =>
      hasBytesAt(bytes, 0, latin1('RIFF')) &&
      hasBytesAt(bytes, webpFormatOffset, latin1('WEBP')),
  ],
  ['image/avif', (bytes) => hasBrand(bytes, ['avif', 'avis'])],
  ['image/heic', (bytes) => hasBrand(bytes, ['heic', 'heix', 'heim', 'heis'])],
  ['image/heif', (bytes) => hasBrand(bytes, ['mif1', 'msf1'])],
  ['image/x-icon', isIco],
  ['image/bmp', isBmp],
  ['image/svg+xml', isSvg],
];

// The image type a file's first bytes name, or nothing when they match no format the Server draws.
export const sniffImageMime = (bytes: Buffer): string | undefined =>
  imageSignatures.find(([, matches]): boolean => matches(bytes))?.[0];
