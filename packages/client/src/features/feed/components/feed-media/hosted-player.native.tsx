import Constants from 'expo-constants';
import type * as React from 'react';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { hostedWebViewProps } from '../../view/hosted-web-view';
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

// The video site's embedded player, in a WebView centred in the full-screen player and as wide as the screen.
function HostedPlayer({ embedUrl }: HostedPlayerProps): React.JSX.Element {
  const [loads, setLoads] = useState(0);
  const reload = useCallback(() => setLoads((count) => count + 1), []);

  return (
    <View className="flex-1 justify-center">
      <View className="aspect-video w-full">
        <WebView
          key={loads}
          {...hostedWebViewProps({
            embedUrl,
            origin: appOrigin,
            onCrash: reload,
          })}
          style={{ backgroundColor: 'black' }}
        />
      </View>
    </View>
  );
}

export default HostedPlayer;
