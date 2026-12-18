// Reads PNG pictures and says how far two of them differ. No tool outside Node is needed.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

export type Picture = {
  width: number;
  height: number;
  /** Red, green, blue for each pixel. */ rgb: Uint8Array;
};

/** A band of rows to leave out, such as the system's status bar. */
export type Margins = { top: number; bottom: number };

export type Difference = {
  /** Percentage of compared pixels with a channel that differs by more than the threshold. */
  share: number;
  /** Mean of each pixel's largest channel difference, of 255. */
  average: number;
  /** One byte for each pixel of the whole picture: 255 where it differs, else 0. */
  marks: Uint8Array;
};

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toCorner = Math.abs(guess - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

/** Decodes a PNG of 8 or 16 bits a channel, grey, colour or either with alpha, not interlaced. */
export function decodePng(file: Uint8Array): Picture {
  const data = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (!data.subarray(0, 8).equals(signature)) throw new Error('not a PNG');
  const parts: Buffer[] = [];
  let width = 0;
  let height = 0;
  let depth = 0;
  let kind = 0;
  for (let at = 8; at < data.length;) {
    const length = data.readUInt32BE(at);
    const name = data.toString('latin1', at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + length);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8]!;
      kind = body[9]!;
      if (body[12] !== 0) throw new Error('interlaced PNG');
    }
    if (name === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[kind];
  if (!channels || (depth !== 8 && depth !== 16))
    throw new Error(`PNG colour type ${kind}, depth ${depth}`);
  const bytes = depth / 8;
  const step = channels * bytes;
  const stride = width * step;
  const raw = inflateSync(Buffer.concat(parts));
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= step ? rows[to + x - step]! : 0;
      const up = y > 0 ? rows[to + x - stride]! : 0;
      const corner = x >= step && y > 0 ? rows[to + x - stride - step]! : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][
        filter
      ];
      if (guess === undefined) throw new Error(`PNG filter ${filter}`);
      rows[to + x] = raw[from + x]! + guess;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  const colour = channels >= 3;
  for (let pixel = 0; pixel < width * height; pixel++) {
    const at = pixel * step;
    rgb[pixel * 3] = rows[at]!;
    rgb[pixel * 3 + 1] = rows[colour ? at + bytes : at]!;
    rgb[pixel * 3 + 2] = rows[colour ? at + 2 * bytes : at]!;
  }
  return { width, height, rgb };
}

export function readPng(path: string): Picture {
  return decodePng(readFileSync(path));
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function chunk(name: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'latin1');
  out.set(body, 8);
  let crc = 0xffffffff;
  for (let at = 4; at < 8 + body.length; at++)
    crc = crcTable[(crc ^ out[at]!) & 255]! ^ (crc >>> 8);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + body.length);
  return out;
}

/** Encodes one byte a pixel as a grey PNG. */
export function encodeGreyPng(
  width: number,
  height: number,
  grey: Uint8Array,
): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++)
    raw.set(grey.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** Compares two pictures of one size, leaving out the rows in the margins. */
export function difference(
  one: Picture,
  other: Picture,
  margins: Margins = { top: 0, bottom: 0 },
  threshold = 12,
): Difference {
  if (one.width !== other.width || one.height !== other.height) {
    throw new Error(
      `sizes differ: ${one.width}x${one.height} and ${other.width}x${other.height}`,
    );
  }
  const { width, height } = one;
  const marks = new Uint8Array(width * height);
  let far = 0;
  let sum = 0;
  for (let pixel = 0; pixel < width * height; pixel++) {
    const at = pixel * 3;
    const most = Math.max(
      Math.abs(one.rgb[at]! - other.rgb[at]!),
      Math.abs(one.rgb[at + 1]! - other.rgb[at + 1]!),
      Math.abs(one.rgb[at + 2]! - other.rgb[at + 2]!),
    );
    if (most > threshold) marks[pixel] = 255;
    const row = Math.floor(pixel / width);
    if (row < margins.top || row >= height - margins.bottom) continue;
    if (most > threshold) far++;
    sum += most;
  }
  const compared = width * Math.max(0, height - margins.top - margins.bottom);
  return {
    share: compared ? (100 * far) / compared : 0,
    average: compared ? sum / compared : 0,
    marks,
  };
}

/** Compares two PNG files and, when asked, writes where they differ. */
export function compareFiles(
  real: string,
  ours: string,
  margins: Margins,
  marksPath?: string,
): Difference {
  const one = readPng(real);
  const result = difference(one, readPng(ours), margins);
  if (marksPath)
    writeFileSync(
      marksPath,
      encodeGreyPng(one.width, one.height, result.marks),
    );
  return result;
}
