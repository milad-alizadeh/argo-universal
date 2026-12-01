import Constants from 'expo-constants';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { HostedPlayerProps } from './hosted-player-props';

/*
 * The page the player loads from names the app by its bundle identifier, as YouTube asks of apps, so the video site
 * sees who embeds it: its player refuses a page with no Referer (error 153). The identifier comes from the app config.
 */
const appIdentifier =
  Platform.OS === 'ios'
    ? Constants.expoConfig?.ios?.bundleIdentifier
    : Constants.expoConfig?.android?.package;

const appOrigin = appIdentifier ? `https://${appIdentifier}` : undefined;

const escapedAttribute = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

// The site's player fills a black page; it plays inline, and its own fullscreen button takes the whole screen.
const playerPage = (embedUrl: string): string => `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
</head><body><iframe src="${escapedAttribute(embedUrl)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;

// The video site's embedded player, in a WebView centred in the full-screen player and as wide as the screen.
function HostedPlayer({ embedUrl }: HostedPlayerProps): React.JSX.Element {
  return (
    <View className="flex-1 justify-center">
      <View className="aspect-video w-full">
        <WebView
          source={{ html: playerPage(embedUrl), baseUrl: appOrigin }}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          allowsPictureInPictureMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={['https://*']}
          setSupportMultipleWindows={false}
          style={{ backgroundColor: 'black' }}
        />
      </View>
    </View>
  );
}

export default HostedPlayer;
