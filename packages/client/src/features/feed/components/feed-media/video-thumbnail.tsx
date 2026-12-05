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
  unavailable?: boolean;
  // A line under the poster, such as the site it plays from.
  caption?: string;
  // Nothing to play, such as a file the Server will not read: the card keeps its place but does not open.
  onPress?: () => void;
}

/*
 * A video in the Feed: its poster and a play mark. Nothing plays here; a press opens the player full screen.
 * The poster occupies the same space as a Feed image.
 */
export function VideoThumbnail(props: VideoThumbnailProps): React.JSX.Element {
  const { name, poster, caption, onPress } = props;

  return (
    <View className="max-w-full gap-1">
      <MediaThumbnail
        name={name}
        uri={poster ?? undefined}
        unavailable={props.unavailable || poster === null}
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
