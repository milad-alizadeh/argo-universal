import { Spinner } from '@repo/kit/primitives/status/spinner';
import { useVideoPlayer, VideoView } from 'expo-video';
import type * as React from 'react';
import { lazy, Suspense, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { MediaModal } from '../media-modal.native';
import { HostedPlayerBoundary } from './hosted-player-boundary';
import type { OpenVideoProps, PlayableVideo } from './open-video-props';
import { StayAwake } from './stay-awake';

// The video sites' players come with the WebView library, loaded only when one opens, so a local video never needs it.
const HostedPlayer = lazy(() => import('./hosted-player'));

const isAndroid = Platform.OS === 'android';

export function OpenVideo({
  open,
  name,
  video,
  onClose,
}: OpenVideoProps): React.JSX.Element | null {
  return open ? (
    <VideoModal name={name} video={video} onClose={onClose} />
  ) : null;
}

function VideoModal({
  name,
  video,
  onClose,
}: Omit<OpenVideoProps, 'open'>): React.JSX.Element {
  const [isModalShown, setModalShown] = useState(false);

  return (
    <MediaModal
      open
      label={name}
      onClose={onClose}
      onShow={() => setModalShown(true)}
    >
      <StayAwake />
      {isModalShown ? (
        <Played video={video} name={name} onClose={onClose} />
      ) : (
        <Waiting />
      )}
    </MediaModal>
  );
}

function Played({
  video,
  name,
  onClose,
}: {
  video: PlayableVideo;
  name: string;
  onClose: () => void;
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
    <FilePlayer uri={video.uri} name={name} onClose={onClose} />
  );
}

// The reader pressed play to open it, so it plays at once.
function FilePlayer({
  uri,
  name,
  onClose,
}: {
  uri: string;
  name: string;
  onClose: () => void;
}): React.JSX.Element {
  const player = useVideoPlayer(uri, (created) => created.play());
  const view = useRef<VideoView>(null);
  const requestedFullscreen = useRef(false);
  const fullscreen = useRef(false);
  const pictureInPicture = useRef(false);

  // Android needs the video surface attached before moving it to the fullscreen Activity.
  const enterFullscreen = (): void => {
    if (requestedFullscreen.current || !view.current) return;
    requestedFullscreen.current = true;
    // The shared media header can close the inline player if fullscreen fails.
    void view.current.enterFullscreen().catch(() => {});
  };

  return (
    <VideoView
      ref={view}
      player={player}
      nativeControls
      allowsPictureInPicture
      startsPictureInPictureAutomatically={isAndroid}
      fullscreenOptions={{ enable: true, keepFullscreenOnPiPStop: 'always' }}
      onLayout={isAndroid ? undefined : enterFullscreen}
      onFirstFrameRender={isAndroid ? enterFullscreen : undefined}
      onFullscreenEnter={() => {
        fullscreen.current = true;
      }}
      onFullscreenExit={() => {
        fullscreen.current = false;

        if (!pictureInPicture.current) onClose();
      }}
      onPictureInPictureStart={() => {
        pictureInPicture.current = true;
      }}
      onPictureInPictureStop={() => {
        pictureInPicture.current = false;

        if (!fullscreen.current) onClose();
      }}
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
