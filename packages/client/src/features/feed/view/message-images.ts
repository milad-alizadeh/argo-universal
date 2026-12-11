import type { ContentBlock } from '@repo/contracts';
import {
  type FeedImageSource,
  feedMediaKey,
  isFeedImage,
  mediaInText,
  mediaOfLink,
  uniqueMedia,
} from './feed-media-links';
import { imageKeyAt, type PageImage } from './keyed-image';

function messageImageSources(block: ContentBlock): FeedImageSource[] {
  if (block.type === 'text') return mediaInText(block.text).filter(isFeedImage);

  if (block.type !== 'resource_link') return [];
  const source = mediaOfLink(block);

  return source && isFeedImage(source) ? [source] : [];
}

// A named image's key: its row's id and the image's own key, so one image named in two messages is two pages.
export const namedImageKey = (rowId: string, source: FeedImageSource): string =>
  `${rowId}:${feedMediaKey(source)}`;

// A message's images, attached and named, in the order the message draws them, each once.
export function messageImages(
  content: readonly ContentBlock[],
  rowId: string,
): PageImage[] {
  const sources = content.map(messageImageSources);

  const named = new Map(
    uniqueMedia(sources.flat())
      .filter(isFeedImage)
      .map((source) => [feedMediaKey(source), source]),
  );

  return content.flatMap((block, index): PageImage[] => {
    if (block.type === 'image')
      return [{ key: imageKeyAt(rowId, index), image: block }];

    return (sources[index] ?? []).flatMap((image): PageImage[] => {
      const key = feedMediaKey(image);
      const source = named.get(key);
      named.delete(key);

      return source
        ? [{ key: namedImageKey(rowId, source), rowId, source }]
        : [];
    });
  });
}
