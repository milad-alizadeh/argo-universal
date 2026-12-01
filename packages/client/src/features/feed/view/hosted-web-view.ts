import type { WebViewProps } from 'react-native-webview';

const escapedAttribute = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

// The site's player fills a black page; it plays inline, and its own fullscreen button takes the whole screen.
const playerPage = (embedUrl: string): string => `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
</head><body><iframe src="${escapedAttribute(embedUrl)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;

export interface HostedWebView {
  embedUrl: string;
  // The `https://` address the page loads from, which the video site reads as the Referer; none where the app config names no identifier.
  origin: string | undefined;
  // The system ended the page's process, which leaves a blank player until it loads again.
  onCrash: () => void;
}

type HostedWebViewProps = Required<
  Pick<
    WebViewProps,
    | 'allowsInlineMediaPlayback'
    | 'allowsFullscreenVideo'
    | 'allowsPictureInPictureMediaPlayback'
    | 'allowsAirPlayForMediaPlayback'
    | 'mediaPlaybackRequiresUserAction'
    | 'originWhitelist'
    | 'setSupportMultipleWindows'
  >
> & {
  source: { html: string; baseUrl: string | undefined };
  onContentProcessDidTerminate: () => void;
  onRenderProcessGone: () => void;
};

/*
 * How the web view that holds a video site's player is set up: it plays inline and in picture in picture, sends to
 * AirPlay, and starts at once, since the reader pressed play to open it. It loads only `https://` pages, opens no window,
 * and reloads when iOS or Android ends the process that drew it.
 */
export const hostedWebViewProps = ({
  embedUrl,
  origin,
  onCrash,
}: HostedWebView): HostedWebViewProps => ({
  source: { html: playerPage(embedUrl), baseUrl: origin },
  allowsInlineMediaPlayback: true,
  allowsFullscreenVideo: true,
  allowsPictureInPictureMediaPlayback: true,
  allowsAirPlayForMediaPlayback: true,
  mediaPlaybackRequiresUserAction: false,
  originWhitelist: ['https://*'],
  setSupportMultipleWindows: false,
  onContentProcessDidTerminate: onCrash,
  onRenderProcessGone: onCrash,
});
