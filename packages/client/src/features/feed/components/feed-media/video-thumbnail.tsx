import { PlayMark } from '@repo/kit/primitives/content/media-marks';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';
import { MediaThumbnail } from '#lib/product/media-thumbnail';

export interface VideoThumbnailProps {
  // The video's name or title, for its label and for a card with no poster.
  name: string;
  // An image URL of the poster; empty while it loads or when there is none.
  poster?: string | null;
  // The start of the video itself, when there is no poster: its first frame draws instead. Empty while it loads.
  firstFrame?: string;
  unavailable?: boolean;
  // A line under the poster, such as the site it plays from.
  caption?: string;
  // Nothing to play, such as a file the Server will not read: the card keeps its place but does not open.
  onPress?: () => void;
}

/*
 * A video in the Feed: its poster and a play mark. Nothing plays here; a press opens the player full screen.
 * Every card is one 16:9 size, 120 pt high, so a row keeps the height it first drew with whatever arrives after.
 */
export function VideoThumbnail(props: VideoThumbnailProps): React.JSX.Element {
  const { name, poster, firstFrame, caption, onPress } = props;

  return (
    <View className="max-w-full gap-1">
      <MediaThumbnail
        name={name}
        size="video"
        uri={(firstFrame ?? poster) || undefined}
        video={firstFrame !== undefined}
        unavailable={
          props.unavailable || (firstFrame === undefined && poster === null)
        }
        action={{
          label: onPress ? `Play video, ${name}` : `Video, ${name}`,
          unavailableLabel: onPress
            ? `Play video, ${name}, preview unavailable`
            : undefined,
          onPress,
          pressBeforeLoad: true,
        }}
      >
        {onPress && (
          <View className="pointer-events-none absolute inset-0 items-center justify-center">
            <PlayMark />
          </View>
        )}
      </MediaThumbnail>
      {caption !== undefined && (
        <Text role="secondary" tone="muted" numberOfLines={1}>
          {caption}
        </Text>
      )}
    </View>
  );
}
