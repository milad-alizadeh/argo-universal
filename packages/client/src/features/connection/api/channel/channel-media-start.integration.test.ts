import { blobPath } from '@repo/contracts';
import { startEngineTestHost } from '@repo/engine/mocks';
import { afterEach, expect, it } from 'vitest';
import { phoneOn, type Phone } from '../../../../../mocks/slow-channel-client';
import { ChannelMedia, videoStartBytes, videoStartPath } from './channel-media';
import { memoryMedia, objectUrls } from './media-store-core';

const phones: Phone[] = [];

afterEach(async () => {
  for (const phone of phones.splice(0)) await phone.close();
});

// A recording several times the start that is read for its first frame.
const videoBytes = 6 * videoStartBytes;

// The channel's framing, encryption and HTTP headers on top of the bytes asked for.
const overheadBytes = 64 * 1024;

async function pairedVideo(): Promise<{ phone: Phone; path: string }> {
  const host = await startEngineTestHost();
  const phone = await phoneOn(host);

  phones.push(phone);
  const form = new FormData();

  form.set(
    'file',
    new Blob([new Uint8Array(videoBytes)], { type: 'video/webm' }),
    'recording.webm',
  );
  const stored = await phone.client.blob.upload.mutate(form);

  return { phone, path: blobPath(stored.blobId) };
}

function watched(media: ChannelMedia, path: string): Promise<void> {
  return new Promise((resolve) => {
    media.watch(path, resolve);
  });
}

it('brings only the start of a paired Server video down the channel for its first frame', async () => {
  const { phone, path } = await pairedVideo();

  const media = new ChannelMedia(
    phone.media,
    memoryMedia(objectUrls).store(''),
  );

  // The channel's handshake is paid before counting, as an open Feed has paid it already.
  await phone.media(path, { method: 'HEAD' });

  const before = phone.received();

  await watched(media, videoStartPath(path));

  const start = phone.received() - before;

  console.info(
    `First frame of a ${videoBytes} byte video from a paired Server: ${start} bytes down the channel`,
  );
  expect(media.urlFor(videoStartPath(path))).not.toBe('');
  expect(start).toBeGreaterThanOrEqual(videoStartBytes);
  expect(start).toBeLessThan(videoStartBytes + overheadBytes);
});
