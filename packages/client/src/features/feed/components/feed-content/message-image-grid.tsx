import type { ContentBlock, ImageContent } from '@repo/contracts';
import { Grid } from '@repo/kit/primitives/layout/grid';
import type * as React from 'react';
import { useMemo } from 'react';
import {
  type FeedImageSource,
  feedMediaKey,
  isFeedImage,
  mediaInText,
  mediaOfLink,
  uniqueMedia,
} from '../../view/feed-media-links';
import { imageKeyAt } from '../../view/keyed-image';
import { FeedImage } from '../feed-image';
import { FeedMediaImage } from '../feed-media/feed-media-image';

interface MessageImageGridProps {
  content: readonly ContentBlock[];
  rowId: string;
}

function messageImageSources(block: ContentBlock): FeedImageSource[] {
  if (block.type === 'text') return mediaInText(block.text).filter(isFeedImage);

  if (block.type !== 'resource_link') return [];
  const source = mediaOfLink(block);

  return source && isFeedImage(source) ? [source] : [];
}

type GridImage = { key: string } & (
  | { image: ImageContent }
  | { source: FeedImageSource }
);

function gridImages(
  content: readonly ContentBlock[],
  rowId: string,
): GridImage[] {
  const sources = content.map(messageImageSources);

  const named = new Map(
    uniqueMedia(sources.flat())
      .filter(isFeedImage)
      .map((source) => [feedMediaKey(source), source]),
  );

  return content.flatMap((block, index): GridImage[] => {
    if (block.type === 'image')
      return [{ key: imageKeyAt(rowId, index), image: block }];

    return (sources[index] ?? []).flatMap((image): GridImage[] => {
      const key = feedMediaKey(image);
      const source = named.get(key);
      named.delete(key);

      return source ? [{ key, source }] : [];
    });
  });
}

// Named images and attached images share one two-column Grid under the message.
export function MessageImageGrid({
  content,
  rowId,
}: MessageImageGridProps): React.JSX.Element | null {
  const images = useMemo(() => gridImages(content, rowId), [content, rowId]);

  if (!images.length) return null;
  const inGrid = images.length > 1;

  const items = images.map((item) =>
    'image' in item ? (
      <FeedImage
        key={item.key}
        image={item.image}
        imageKey={item.key}
        size={inGrid ? 'grid' : 'feed'}
      />
    ) : (
      <FeedMediaImage
        key={item.key}
        source={item.source}
        rowId={rowId}
        inGrid={inGrid}
      />
    ),
  );

  return inGrid ? (
    <Grid columns={2} gap={2}>
      {items}
    </Grid>
  ) : (
    (items[0] ?? null)
  );
}
