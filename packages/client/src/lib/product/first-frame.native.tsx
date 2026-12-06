import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import type * as React from 'react';
import { useEffect, useEffectEvent, useState } from 'react';
import { Platform } from 'react-native';
import type { FirstFrameProps } from './first-frame-props';

const fill = { width: '100%', height: '100%' } as const;

// iOS cannot decode WebM at all, so none of it is read.
export const drawsFirstFrame = (mime: string): boolean =>
  !(Platform.OS === 'ios' && mime === 'video/webm');

/*
 * The platform's own first frame of a video: a player made for that one frame reads the start of the file, and is
 * released as soon as the frame is made, so the Feed holds no player.
 */
export function FirstFrame({
  uri,
  onLoad,
  onError,
}: FirstFrameProps): React.JSX.Element | null {
  const [frame, setFrame] = useState<VideoThumbnail | null>(null);
  // The handlers change each draw; the frame depends on the file alone.
  const failed = useEffectEvent(onError);

  const made = useEffectEvent((frame: VideoThumbnail) =>
    onLoad({ width: frame.width, height: frame.height }),
  );

  useEffect(() => {
    const player = createVideoPlayer(uri);
    let current = true;

    player
      .generateThumbnailsAsync(0)
      .then(([thumbnail]) => {
        if (!current) return;

        if (!thumbnail) return failed();
        setFrame(thumbnail);
        // An image drawn from a thumbnail reports no load of its own, so the frame counts as drawn once it is made.
        made(thumbnail);
      })
      .catch(() => {
        if (current) failed();
      })
      .finally(() => player.release());

    return (): void => {
      current = false;
    };
  }, [uri]);

  if (!frame) return null;

  return (
    <Image
      source={frame}
      accessible={false}
      contentFit="cover"
      style={fill}
      onError={onError}
    />
  );
}
