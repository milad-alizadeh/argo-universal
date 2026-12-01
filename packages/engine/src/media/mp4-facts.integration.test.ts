import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readMp4Facts } from './mp4-facts';

let folder: string;

beforeEach((): void => {
  folder = mkdtempSync(join(tmpdir(), 'mp4-facts-'));
});

afterEach((): void => {
  rmSync(folder, { recursive: true, force: true });
});

const box = (type: string, ...payload: Buffer[]): Buffer => {
  const body = Buffer.concat(payload);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length, 0);
  header.write(type, 4, 'latin1');

  return Buffer.concat([header, body]);
};

// A box whose size is a 64-bit number, which a file over 4 GiB must use.
const largeBox = (type: string, ...payload: Buffer[]): Buffer => {
  const body = Buffer.concat(payload);
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write(type, 4, 'latin1');
  header.writeBigUInt64BE(BigInt(16 + body.length), 8);

  return Buffer.concat([header, body]);
};

const mvhd = (timescale: number, duration: number, version = 0): Buffer => {
  const body = Buffer.alloc(version === 1 ? 112 : 100);
  body.writeUInt8(version, 0);

  if (version === 1) {
    body.writeUInt32BE(timescale, 20);
    body.writeBigUInt64BE(BigInt(duration), 24);
  } else {
    body.writeUInt32BE(timescale, 12);
    body.writeUInt32BE(duration, 16);
  }

  return box('mvhd', body);
};

const tkhd = (picture: {
  width: number;
  height: number;
  turned?: boolean;
}): Buffer => {
  const body = Buffer.alloc(84);
  // The 16.16 numbers sit after the matrix, whose first and fifth entries are zero when the picture is turned.
  const identity = picture.turned ? 0 : 0x1_00_00;
  body.writeInt32BE(identity, 40);
  body.writeInt32BE(identity, 56);
  body.writeUInt32BE(picture.width * 0x1_00_00, 76);
  body.writeUInt32BE(picture.height * 0x1_00_00, 80);

  return box('tkhd', body);
};

const track = (picture: Parameters<typeof tkhd>[0]): Buffer =>
  box('trak', tkhd(picture), box('mdia', Buffer.alloc(40)));

const ftyp = box('ftyp', Buffer.from('isom\x00\x00\x02\x00isomiso2', 'latin1'));

const media = box('mdat', Buffer.alloc(4096));

const write = (name: string, ...parts: Buffer[]): string => {
  const path = join(folder, name);
  writeFileSync(path, Buffer.concat(parts));

  return path;
};

it('reads the length and the shape of the video track, skipping an audio track', async (): Promise<void> => {
  const movie = box(
    'moov',
    mvhd(1000, 12_500),
    track({ width: 0, height: 0 }),
    track({ width: 1280, height: 720 }),
  );

  expect(await readMp4Facts(write('a.mp4', ftyp, movie, media))).toEqual({
    durationSeconds: 12.5,
    width: 1280,
    height: 720,
  });
});

it('finds a movie box that comes after the media', async (): Promise<void> => {
  const movie = box(
    'moov',
    mvhd(600, 1200),
    track({ width: 640, height: 360 }),
  );

  expect(await readMp4Facts(write('b.mov', ftyp, media, movie))).toEqual({
    durationSeconds: 2,
    width: 640,
    height: 360,
  });
});

it('reads a 64-bit box size and a version 1 movie header', async (): Promise<void> => {
  const movie = largeBox(
    'moov',
    mvhd(1000, 5000, 1),
    track({ width: 320, height: 240 }),
  );

  expect(
    await readMp4Facts(
      write('c.mp4', ftyp, largeBox('mdat', Buffer.alloc(64)), movie),
    ),
  ).toEqual({ durationSeconds: 5, width: 320, height: 240 });
});

it('swaps the width and the height of a picture the matrix turns', async (): Promise<void> => {
  const movie = box(
    'moov',
    mvhd(1000, 1000),
    track({ width: 1920, height: 1080, turned: true }),
  );

  expect(await readMp4Facts(write('d.mov', ftyp, media, movie))).toMatchObject({
    width: 1080,
    height: 1920,
  });
});

it('has no facts for a file that is not an ISO media file', async (): Promise<void> => {
  const webm = Buffer.from('1a45dfa3010000000000001f4286810142f7', 'hex');

  expect(await readMp4Facts(write('e.webm', webm, Buffer.alloc(200)))).toEqual({
    durationSeconds: null,
    width: null,
    height: null,
  });
});

it('has no facts for a file cut off inside its movie box', async (): Promise<void> => {
  const movie = box('moov', mvhd(1000, 1000), track({ width: 10, height: 10 }));

  expect(
    await readMp4Facts(write('f.mp4', ftyp, movie.subarray(0, 30))),
  ).toEqual({ durationSeconds: null, width: null, height: null });
});
