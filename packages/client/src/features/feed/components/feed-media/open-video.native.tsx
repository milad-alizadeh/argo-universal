import { Spinner } from '@repo/kit/primitives/status/spinner';
import { useKeepAwake } from 'expo-keep-awake';
import { useVideoPlayer, VideoView } from 'expo-video';
import type * as React from 'react';
import { lazy, Suspense } from 'react';
import { Modal, View } from 'react-native';
import { FullScreenClose } from '../full-screen-close';
import { HostedPlayerBoundary } from './hosted-player-boundary';
import type { OpenVideoProps, PlayableVideo } from './open-video-props';

// The video sites' players come with the WebView library, loaded only when one opens, so a local video never needs it.
const HostedPlayer = lazy(() => import('./hosted-player'));

/*
 * The phone's player: the video fills the screen on black with the system's own controls, picture in picture among them.
 * It is drawn only while open, so the Feed never holds a player, and closing it releases the one it made.
 */
export function OpenVideo({
  name,
  video,
  onClose,
}: OpenVideoProps): React.JSX.Element {
  // The screen stays on while a video is open, as a web view's player does not hold it on by itself.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        role="dialog"
        aria-modal
        aria-label={name}
        className="flex-1 bg-scrim"
        onAccessibilityEscape={onClose}
      >
        <Played video={video} name={name} />
        <FullScreenClose onPress={onClose} />
      </View>
    </Modal>
  );
}

function Played({
  video,
  name,
}: {
  video: PlayableVideo;
  name: string;
}): React.JSX.Element {
  if (video.kind === 'embed')
    return (
      <HostedPlayerBoundary href={video.href}>
        <Suspense fallback={<Waiting />}>
          <HostedPlayer embedUrl={video.embedUrl} href={video.href} />
        </Suspense>
      </HostedPlayerBoundary>
    );

  // A paired Server's video plays once the whole file has arrived on the Device.
  return video.uri === '' ? (
    <Waiting />
  ) : (
    <FilePlayer uri={video.uri} name={name} />
  );
}

// The reader pressed play to open it, so it plays at once.
function FilePlayer({
  uri,
  name,
}: {
  uri: string;
  name: string;
}): React.JSX.Element {
  const player = useVideoPlayer(uri, (created) => created.play());

  return (
    <VideoView
      player={player}
      nativeControls
      allowsPictureInPicture
      contentFit="contain"
      accessibilityLabel={name}
      style={{ flex: 1 }}
    />
  );
}

function Waiting(): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center">
      <Spinner accessibilityLabel="Loading video" />
    </View>
  );
}
