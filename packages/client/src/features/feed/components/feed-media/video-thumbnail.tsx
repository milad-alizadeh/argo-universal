import { MediaBadge, PlayMark } from '@repo/kit/primitives/content/media-marks';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { Image, Pressable, View } from 'react-native';

// How the poster stands: the video's own orientation, so a phone's screen recording stands tall beside a landscape clip.
export type VideoOrientation = 'landscape' | 'portrait' | 'square';

/*
 * Every poster is one height whatever its orientation, so a row keeps the height it first drew with when the
 * video's orientation arrives after it (ADR-0069). Only the width follows the orientation.
 */
const posterWidths: Record<VideoOrientation, string> = {
  landscape: 'w-53',
  portrait: 'w-17',
  square: 'w-30',
};

const secondsPerMinute = 60;

const secondsPerHour = 3600;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

// `0:42`, `31:07`, `1:02:05`, as a video player writes a length.
export function videoDuration(totalSeconds: number): string {
  const whole = Math.round(totalSeconds);
  const hours = Math.floor(whole / secondsPerHour);
  const minutes = Math.floor((whole % secondsPerHour) / secondsPerMinute);
  const seconds = twoDigits(whole % secondsPerMinute);

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${seconds}`
    : `${minutes}:${seconds}`;
}

export interface VideoThumbnailProps {
  // The video's name or title, for its label and for a card with no poster.
  name: string;
  // An image URL of the poster; empty while it loads or when there is none.
  poster?: string;
  durationSeconds?: number | null;
  orientation: VideoOrientation;
  // A line under the poster, such as the file's size or the site it plays from.
  caption?: string;
  // Nothing to play, such as a file the Server will not read: the card keeps its place but does not open.
  onPress?: () => void;
}

// No poster yet, or none could be made: the name stands in its place, under the play mark.
function NameCard({ name }: { name: string }): React.JSX.Element {
  return (
    <View className="absolute inset-x-2 bottom-1.5">
      <Text role="badge" tone="muted" numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

function posterLabel({
  name,
  durationSeconds,
  onPress,
}: VideoThumbnailProps): string {
  if (!onPress) return `Video, ${name}`;

  return typeof durationSeconds === 'number'
    ? `Play video, ${name}, ${videoDuration(durationSeconds)}`
    : `Play video, ${name}`;
}

// A video in the Feed: its poster, a play mark and its length. Nothing plays here; a press opens the player full screen.
export function VideoThumbnail(props: VideoThumbnailProps): React.JSX.Element {
  const { poster, durationSeconds, orientation, caption } = props;
  const drawn = poster !== undefined && poster !== '';

  return (
    <View className="max-w-full gap-1">
      <Pressable
        role="button"
        aria-label={posterLabel(props)}
        disabled={!props.onPress}
        onPress={props.onPress}
        className={`h-30 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted ${posterWidths[orientation]}`}
      >
        {drawn ? (
          <Image
            source={{ uri: poster }}
            resizeMode="cover"
            className="absolute inset-0"
          />
        ) : (
          <NameCard name={props.name} />
        )}
        {props.onPress && <PlayMark />}
        {typeof durationSeconds === 'number' && (
          <MediaBadge text={videoDuration(durationSeconds)} />
        )}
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
