import { PlayMark } from '@repo/kit/primitives/content/media-marks';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { Image, Pressable, View } from 'react-native';
import { NameCard } from './name-card';

export interface VideoThumbnailProps {
  // The video's name or title, for its label and for a card with no poster.
  name: string;
  // An image URL of the poster; empty while it loads or when there is none.
  poster?: string;
  // A line under the poster, such as the site it plays from.
  caption?: string;
  // Nothing to play, such as a file the Server will not read: the card keeps its place but does not open.
  onPress?: () => void;
}

/*
 * A video in the Feed: its poster and a play mark. Nothing plays here; a press opens the player full screen.
 * Every card is one 16:9 size, so a row keeps the height it first drew with whatever arrives after.
 */
export function VideoThumbnail(props: VideoThumbnailProps): React.JSX.Element {
  const { name, poster, caption, onPress } = props;
  const drawn = poster !== undefined && poster !== '';

  return (
    <View className="max-w-full gap-1">
      <Pressable
        role="button"
        aria-label={onPress ? `Play video, ${name}` : `Video, ${name}`}
        disabled={!onPress}
        onPress={onPress}
        className="aspect-video h-30 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted"
      >
        {drawn ? (
          <Image
            source={{ uri: poster }}
            resizeMode="cover"
            className="absolute inset-0"
          />
        ) : (
          <NameCard name={name} />
        )}
        {onPress && <PlayMark />}
        <View
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-lg border border-border"
        />
      </Pressable>
      {caption !== undefined && (
        <Text role="secondary" tone="muted" numberOfLines={1}>
          {caption}
        </Text>
      )}
    </View>
  );
}
