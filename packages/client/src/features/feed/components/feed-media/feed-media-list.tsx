import type * as React from 'react';
import { View } from 'react-native';
import {
  type FeedMediaSource,
  feedMediaKey,
} from '../../view/feed-media-links';
import { FeedMediaImage } from './feed-media-image';
import { FeedVideo } from './feed-video';

function FeedMediaItem({
  source,
  rowId,
}: {
  source: FeedMediaSource;
  rowId?: string;
}): React.JSX.Element | null {
  return source.kind === 'local-image' || source.kind === 'web-image' ? (
    <FeedMediaImage source={source} rowId={rowId} />
  ) : (
    <FeedVideo source={source} />
  );
}

interface FeedMediaListProps {
  sources: readonly FeedMediaSource[];
  // A person's message lines up at its end, beside its bubble.
  align?: 'start' | 'end';
  rowId?: string;
}

// The videos and images a message names, under its words, each once.
export function FeedMediaList({
  sources,
  align = 'start',
  rowId,
}: FeedMediaListProps): React.JSX.Element | null {
  if (sources.length === 0) return null;

  return (
    <View
      className={`max-w-full flex-row flex-wrap items-start gap-1.5 ${align === 'end' ? 'justify-end' : ''}`}
    >
      {sources.map((source) => (
        <FeedMediaItem
          key={feedMediaKey(source)}
          source={source}
          rowId={rowId}
        />
      ))}
    </View>
  );
}
