import { beforeEach, expect, it } from 'vitest';
import { startEngineTestHost } from '#mocks/engine';
import { userTokenHeaders } from '#mocks/engine-proof';

const content = Buffer.from('0123456789abcdefghij');

const contentRange = 'content-range';

let blobId: string;

type Read = { method?: string; headers?: Record<string, string> };

let read: (init?: Read) => Promise<Response>;

beforeEach(async (): Promise<void> => {
  const { caller, home, url } = await startEngineTestHost();
  const form = new FormData();
  form.set('file', new File([content], 'clip.mp4', { type: 'video/mp4' }));
  const stored = await caller.blob.upload(form);
  const headers = await userTokenHeaders(home);

  blobId = stored.blobId;
  read = (init = {}): Promise<Response> =>
    fetch(`${url}/blobs/${blobId}`, {
      ...init,
      headers: { ...headers, ...init.headers },
    });
});

const text = async (response: Response): Promise<string> =>
  Buffer.from(await response.arrayBuffer()).toString();

it('answers the whole Blob with its stored type, ETag and range support', async (): Promise<void> => {
  const response = await read();

  expect(response.status).toBe(200);
  expect(await text(response)).toBe(content.toString());
  expect(response.headers.get('content-type')).toBe('video/mp4');
  expect(response.headers.get('accept-ranges')).toBe('bytes');
  expect(response.headers.get('etag')).toBe(`"${blobId}"`);
  expect(response.headers.get('cache-control')).toBe(
    'private, max-age=31536000, immutable',
  );
});

it('answers a middle range with 206 and its Content-Range', async (): Promise<void> => {
  const response = await read({ headers: { range: 'bytes=5-9' } });

  expect(response.status).toBe(206);
  expect(response.headers.get(contentRange)).toBe('bytes 5-9/20');
  expect(response.headers.get('content-length')).toBe('5');
  expect(await text(response)).toBe('56789');
});

it('answers an open-ended range to the end', async (): Promise<void> => {
  const response = await read({ headers: { range: 'bytes=15-' } });

  expect(response.status).toBe(206);
  expect(await text(response)).toBe('fghij');
});

it('answers a suffix range with the last bytes', async (): Promise<void> => {
  const response = await read({ headers: { range: 'bytes=-4' } });

  expect(response.status).toBe(206);
  expect(response.headers.get(contentRange)).toBe('bytes 16-19/20');
  expect(await text(response)).toBe('ghij');
});

it('answers 416 with the length for a range past the end', async (): Promise<void> => {
  const response = await read({ headers: { range: 'bytes=50-60' } });

  expect(response.status).toBe(416);
  expect(response.headers.get(contentRange)).toBe('bytes */20');
});

it('answers HEAD with the length and no body', async (): Promise<void> => {
  const response = await read({ method: 'HEAD' });

  expect(response.status).toBe(200);
  expect(response.headers.get('content-length')).toBe('20');
  expect(response.headers.get('content-type')).toBe('video/mp4');
  expect(await text(response)).toBe('');
});

it('answers a range whose If-Range names another ETag with the whole Blob', async (): Promise<void> => {
  const response = await read({
    headers: { range: 'bytes=5-9', 'if-range': `"${'0'.repeat(64)}"` },
  });

  expect(response.status).toBe(200);
  expect(await text(response)).toBe(content.toString());
});

it('answers a range whose If-Range names its ETag with the range', async (): Promise<void> => {
  const response = await read({
    headers: { range: 'bytes=5-9', 'if-range': `"${blobId}"` },
  });

  expect(response.status).toBe(206);
});
