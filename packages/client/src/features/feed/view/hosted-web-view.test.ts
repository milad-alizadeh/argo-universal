import { expect, it, vi } from 'vitest';
import { hostedWebViewProps } from './hosted-web-view';

const embedUrl =
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1';

const appOrigin = 'https://app.example';

const settingsFor = (
  url: string,
  onCrash = vi.fn<() => void>(),
): ReturnType<typeof hostedWebViewProps> =>
  hostedWebViewProps({ embedUrl: url, origin: appOrigin, onCrash });

it('loads the player again when the system ends the process that drew it, on iOS and on Android', () => {
  const onCrash = vi.fn<() => void>();

  const props = settingsFor(embedUrl, onCrash);

  props.onContentProcessDidTerminate();
  props.onRenderProcessGone();

  expect(onCrash).toHaveBeenCalledTimes(2);
});

it('lets the video go to AirPlay and picture in picture', () => {
  expect(settingsFor(embedUrl)).toMatchObject({
    allowsAirPlayForMediaPlayback: true,
    allowsPictureInPictureMediaPlayback: true,
  });
});

it('names the app as the page the player is embedded in, and escapes the address into it', () => {
  const { source } = settingsFor('https://player.vimeo.com/video/1?a=1&b="2"');

  expect(source.baseUrl).toBe(appOrigin);
  expect(source.html).toContain(
    'src="https://player.vimeo.com/video/1?a=1&amp;b=&quot;2&quot;"',
  );
});
