import { type FileHandle, open } from 'node:fs/promises';

export type Mp4Facts = {
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
};

const noFacts: Mp4Facts = {
  durationSeconds: null,
  width: null,
  height: null,
};

type Box = { type: string; payload: number; end: number };

type Size = { width: number; height: number };

// A box starts with its 32-bit size and its four-letter type; a size of 1 is followed by the real size in 64 bits.
const smallHeader = 8;

const largeHeader = 16;

const typeAt = 4;

const largeSizeMarker = 1;

// A real file has a few dozen boxes on the way to what is read; the cap stops a crafted file from looping.
const maxBoxesRead = 256;

// Where the numbers sit in a movie header (mvhd) after its version byte, by version.
const movieHeader = {
  bytes: 32,
  0: { timescale: 12, duration: 16 },
  1: { timescale: 20, duration: 24 },
};

// A track header (tkhd) holds a 3 by 3 matrix of 16.16 numbers, then the width and height as 16.16 numbers.
const trackHeader = {
  bytes: 96,
  0: { matrix: 40, width: 76 },
  1: { matrix: 52, width: 88 },
};

const matrixDiagonal = { a: 0, d: 16 };

const heightAfterWidth = 4;

// A track's width and height are 16.16 fixed point numbers.
const fixedPointOne = 0x1_00_00;

type Window = { start: number; end: number };

async function readAt(
  file: FileHandle,
  position: number,
  length: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);

  return buffer.subarray(0, bytesRead);
}

// Size 0 means the box runs to the end of its container.
function boxLength(header: Buffer, remaining: number): number | undefined {
  const size = header.readUInt32BE(0);

  if (size === 0) return remaining;

  if (size !== largeSizeMarker) return size;

  return header.length < largeHeader
    ? undefined
    : Number(header.readBigUInt64BE(smallHeader));
}

// A box's header says how long it is, so the boxes after it are found by seeking, never by reading what is between.
async function readBox(
  file: FileHandle,
  position: number,
  limit: number,
): Promise<Box | undefined> {
  const header = await readAt(file, position, largeHeader);

  if (header.length < smallHeader) return undefined;
  const total = boxLength(header, limit - position);

  const headerLength =
    header.readUInt32BE(0) === largeSizeMarker ? largeHeader : smallHeader;

  if (total === undefined || total < headerLength || position + total > limit)
    return undefined;

  return {
    type: header.toString('latin1', typeAt, smallHeader),
    payload: position + headerLength,
    end: position + total,
  };
}

async function findBoxes(
  file: FileHandle,
  window: Window,
  wanted: string,
): Promise<Box[]> {
  const found: Box[] = [];
  let position = window.start;

  for (let count = 0; count < maxBoxesRead; count += 1) {
    const box = await readBox(file, position, window.end);

    if (!box) break;

    if (box.type === wanted) found.push(box);
    position = box.end;
  }

  return found;
}

const insideOf = (box: Box): Window => ({ start: box.payload, end: box.end });

function durationOf(header: Buffer): number | null {
  const version = header.readUInt8(0) === 1 ? 1 : 0;
  const at = movieHeader[version];
  const timescale = header.readUInt32BE(at.timescale);

  const duration =
    version === 1
      ? Number(header.readBigUInt64BE(at.duration))
      : header.readUInt32BE(at.duration);

  return timescale > 0 ? duration / timescale : null;
}

async function readDuration(
  file: FileHandle,
  moov: Box,
): Promise<number | null> {
  const [mvhd] = await findBoxes(file, insideOf(moov), 'mvhd');

  if (!mvhd) return null;
  const header = await readAt(file, mvhd.payload, movieHeader.bytes);

  return header.length < movieHeader.bytes ? null : durationOf(header);
}

// A clip recorded upright on a phone is stored sideways with a matrix that turns it a quarter, so its width and height swap.
const isTurned = (header: Buffer, matrixAt: number): boolean =>
  header.readInt32BE(matrixAt + matrixDiagonal.a) === 0 &&
  header.readInt32BE(matrixAt + matrixDiagonal.d) === 0;

// The shape of a track header; an audio track has none.
function sizeOf(header: Buffer): Size | undefined {
  const at = trackHeader[header.readUInt8(0) === 1 ? 1 : 0];

  if (header.length < at.width + heightAfterWidth * 2) return undefined;
  const width = header.readUInt32BE(at.width) / fixedPointOne;

  const height =
    header.readUInt32BE(at.width + heightAfterWidth) / fixedPointOne;

  if (width < 1 || height < 1) return undefined;

  return isTurned(header, at.matrix)
    ? { width: Math.round(height), height: Math.round(width) }
    : { width: Math.round(width), height: Math.round(height) };
}

async function readTrackSize(
  file: FileHandle,
  trak: Box,
): Promise<Size | undefined> {
  const [tkhd] = await findBoxes(file, insideOf(trak), 'tkhd');

  if (!tkhd) return undefined;

  return sizeOf(await readAt(file, tkhd.payload, trackHeader.bytes));
}

async function readVideoSize(
  file: FileHandle,
  moov: Box,
): Promise<Size | undefined> {
  const tracks = await findBoxes(file, insideOf(moov), 'trak');

  for (const trak of tracks) {
    const size = await readTrackSize(file, trak);

    if (size) return size;
  }

  return undefined;
}

async function readMoov(file: FileHandle): Promise<Mp4Facts> {
  const { size } = await file.stat();
  const [moov] = await findBoxes(file, { start: 0, end: size }, 'moov');

  if (!moov) return noFacts;
  const video = await readVideoSize(file, moov);

  return {
    durationSeconds: await readDuration(file, moov),
    width: video?.width ?? null,
    height: video?.height ?? null,
  };
}

/*
 * The length and shape of an MP4, MOV or M4V from its movie box, reading only the box headers and the two small headers it needs.
 * The movie box often comes last, after the media, so the file is walked by its box sizes, never read through.
 * A file in another container, or a damaged one, has no facts.
 */
export async function readMp4Facts(path: string): Promise<Mp4Facts> {
  const file = await open(path, 'r');

  try {
    return await readMoov(file);
  } catch {
    return noFacts;
  } finally {
    await file.close();
  }
}
