import type { ContentBlock } from '@repo/contracts';
import { Grid } from '@repo/kit/primitives/layout/grid';
import type * as React from 'react';
import { useMemo } from 'react';
import { isNamed } from '../../view/keyed-image';
import { messageImages } from '../../view/message-images';
import { FeedImage } from '../feed-image';
import { FeedMediaImage } from '../feed-media/feed-media-image';

interface MessageImageGridProps {
  content: readonly ContentBlock[];
  rowId: string;
}

// Named images and attached images share one two-column Grid under the message.
export function MessageImageGrid({
  content,
  rowId,
}: MessageImageGridProps): React.JSX.Element | null {
  const images = useMemo(() => messageImages(content, rowId), [content, rowId]);

  if (!images.length) return null;
  const inGrid = images.length > 1;

  const items = images.map((item) =>
    isNamed(item) ? (
      <FeedMediaImage
        key={item.key}
        source={item.source}
        rowId={rowId}
        inGrid={inGrid}
      />
    ) : (
      <FeedImage
        key={item.key}
        image={item.image}
        imageKey={item.key}
        size={inGrid ? 'grid' : 'feed'}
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
