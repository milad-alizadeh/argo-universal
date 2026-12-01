import { afterEach, describe, expect, it, vi } from 'vitest';
import { PreviewUnavailable } from './preview-unavailable';
import { PreviewFixture } from './preview.mocks';
import type { PreviewResponse } from './read-url';

afterEach(() => vi.restoreAllMocks());

const vimeo = 'https://vimeo.com/76979871';

type OEmbedBody = { title: string; thumbnail_url: string; duration: number };

const oembed = (body: OEmbedBody): PreviewResponse => ({
  url: 'https://vimeo.com/api/oembed.json',
  type: 'application/json',
  bytes: Buffer.from(JSON.stringify(body)),
});

describe('Link preview of a video site', () => {
  it("takes the poster and title from the site's oEmbed, without reading the page", async () => {
    const fixture = new PreviewFixture();
    // Every other address answers as the fixture's web page does.
    const page = new PreviewFixture().read;

    fixture.read.mockImplementation(async (url) =>
      url.startsWith('https://vimeo.com/api/oembed.json')
        ? oembed({
            title: 'The New Vimeo Player',
            thumbnail_url: 'https://i.vimeocdn.com/video/1.png',
            duration: 62,
          })
        : page(url),
    );

    expect(await fixture.caller.get({ href: vimeo })).toEqual({
      kind: 'web',
      title: 'The New Vimeo Player',
      domain: 'vimeo.com',
      image: { blobId: 'stored-image', mime: 'image/png', bytes: 8 },
    });
    expect(fixture.read.mock.calls.map(([url]) => url)).toEqual([
      `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(vimeo)}`,
      'https://i.vimeocdn.com/video/1.png',
    ]);
  });

  it.each([
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/oembed?format=json&url=',
    ],
    [
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/oembed?format=json&url=',
    ],
    [
      'https://www.loom.com/share/0123456789abcdef0123456789abcdef',
      'https://www.loom.com/v1/oembed?url=',
    ],
  ])('asks the oEmbed of %s', async (href, endpoint) => {
    const fixture = new PreviewFixture();

    await fixture.caller.get({ href });

    expect(fixture.read.mock.calls[0]?.[0]).toBe(
      `${endpoint}${encodeURIComponent(href)}`,
    );
  });

  it('reads the page when the site will not describe the video, as for a private one', async () => {
    const fixture = new PreviewFixture();
    // Every other address answers as the fixture's web page does.
    const page = new PreviewFixture().read;

    fixture.read.mockImplementation(async (url) => {
      if (url.includes('oembed')) throw new PreviewUnavailable('forbidden');

      return page(url);
    });

    expect(await fixture.caller.get({ href: vimeo })).toMatchObject({
      kind: 'web',
      title: 'A & B',
    });
  });
});
