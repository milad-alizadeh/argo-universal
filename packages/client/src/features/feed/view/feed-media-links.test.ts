import { expect, it } from 'vitest';
import {
  localPath,
  mediaInText,
  mediaOfHref,
  mediaOfLink,
} from './feed-media-links';

const localImage = 'local-image';

it('reads absolute paths and file URIs, and nothing relative', () => {
  expect(localPath('/Users/me/a.mov')).toBe('/Users/me/a.mov');
  expect(localPath('file:///Users/me/My%20Clip.mov')).toBe(
    '/Users/me/My Clip.mov',
  );
  expect(localPath('recordings/a.mov')).toBeNull();
  expect(localPath('//cdn.example.com/a.mov')).toBeNull();
  expect(localPath('file://%E0%A4%A')).toBeNull();
});

it('plays a YouTube link in the privacy-enhanced player from its start time', () => {
  const source = mediaOfHref('https://youtu.be/dQw4w9WgXcQ?t=1m30s');

  expect(source).toMatchObject({ kind: 'hosted', provider: 'youtube' });
  const embed = new URL(source?.kind === 'hosted' ? source.embedUrl : '');

  expect(embed.host).toBe('www.youtube-nocookie.com');
  expect(embed.pathname).toBe('/embed/dQw4w9WgXcQ');
  expect(embed.searchParams.get('start')).toBe('90');
  expect(embed.searchParams.get('playsinline')).toBe('1');
});

it.each([
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
  ['https://youtube.com/shorts/dQw4w9WgXcQ', 'youtube'],
  ['https://vimeo.com/76979871', 'vimeo'],
  ['https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184', 'loom'],
])('knows %s as a %s video', (href, provider) => {
  expect(mediaOfHref(href)).toMatchObject({ kind: 'hosted', provider });
});

it('keeps an unlisted Vimeo video’s hash for its player', () => {
  const source = mediaOfHref('https://vimeo.com/76979871/abc123def');

  expect(source?.kind === 'hosted' && source.embedUrl).toContain('h=abc123def');
});

it('tells video files and images apart by their extension', () => {
  expect(mediaOfHref('https://cdn.example.com/demo.mp4')).toMatchObject({
    kind: 'direct',
    name: 'demo.mp4',
  });
  expect(mediaOfHref('https://cdn.example.com/live.m3u8')).toMatchObject({
    kind: 'direct',
  });
  expect(mediaOfHref('https://cdn.example.com/chart.PNG')).toMatchObject({
    kind: 'web-image',
  });
  expect(mediaOfHref('/Users/me/run/clip.mov')).toMatchObject({
    kind: 'local',
    name: 'clip.mov',
  });
  expect(mediaOfHref('/Users/me/run/shot.png')).toMatchObject({
    kind: localImage,
  });
  expect(mediaOfHref('https://example.com/docs')).toBeNull();
  expect(mediaOfHref('https://www.dailymotion.com/video/x8abcd1')).toBeNull();
  expect(mediaOfHref('https://streamable.com/moo1ab')).toBeNull();
  expect(mediaOfHref('/Users/me/run/notes.txt')).toBeNull();
  expect(mediaOfHref('javascript:alert(1)')).toBeNull();
});

it('finds the media a text names by link, image, bare URL and inline path, once each and in order', () => {
  const text = [
    'Recorded: `/Users/me/run/clip.mov`',
    'Shot: ![After the fix](/Users/me/run/shot.png)',
    'Talk: https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'Again: [the talk](https://www.youtube.com/watch?v=dQw4w9WgXcQ)',
    '![Chart](https://charts.example.com/render?id=7)',
  ].join('\n\n');

  expect(
    mediaInText(text).map((source) => [
      source.kind,
      'name' in source ? source.name : '',
    ]),
  ).toEqual([
    ['local', 'clip.mov'],
    [localImage, 'After the fix'],
    ['hosted', ''],
    ['web-image', 'Chart'],
  ]);
});

it('takes nothing from a fenced code block, and nothing from a text that names no address', () => {
  expect(mediaInText('```sh\nopen /Users/me/run/clip.mov\n```')).toEqual([]);
  expect(mediaInText('All tests pass.')).toEqual([]);
  expect(mediaInText('See `src/app.tsx` and `/tmp/notes.txt`')).toEqual([]);
});

it('keeps the posted image when its path is linked first or its image is wrapped in a link', () => {
  expect(
    mediaInText(
      [
        '[File](</Users/me/A · screenshot>)',
        '[![Screenshot](</Users/me/A · screenshot>)](https://example.com)',
      ].join('\n\n'),
    ),
  ).toEqual([
    {
      kind: localImage,
      path: '/Users/me/A · screenshot',
      name: 'Screenshot',
      posted: true,
    },
  ]);
  expect(mediaInText('![Recording](/Users/me/run.mov)')).toEqual([
    { kind: 'local', path: '/Users/me/run.mov', name: 'Recording' },
  ]);
});

const link = {
  type: 'resource_link',
  name: 'clip.mp4',
  uri: '/Users/me/clip.mp4',
} as const;

it('draws a file reference as media only when it is a video or an image', () => {
  expect(mediaOfLink(link)).toMatchObject({ kind: 'local', name: 'clip.mp4' });
  expect(
    mediaOfLink({ ...link, uri: '/Users/me/shot.png', title: 'Before' }),
  ).toMatchObject({ kind: localImage, name: 'Before' });
  expect(mediaOfLink({ ...link, uri: '/Users/me/notes.md' })).toBeNull();
  expect(
    mediaOfLink({
      ...link,
      uri: 'blob:abc',
      blob: { blobId: 'abc', mime: 'video/quicktime', bytes: 9 },
    }),
  ).toMatchObject({ kind: 'blob', name: 'clip.mp4' });
});
