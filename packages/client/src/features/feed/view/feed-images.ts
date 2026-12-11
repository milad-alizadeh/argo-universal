import type { FeedViewItem } from './feed-view';
import { contentImages, type PageImage } from './keyed-image';
import { messageImages } from './message-images';
import { type FeedRow, isMessage } from './message-row';
import { activityImages, groupImages } from './tool-call-images';

// A settled Agent message also pages through the images it names; any other message, only those attached.
const rowImages = (row: FeedRow): PageImage[] => {
  if (!isMessage(row)) return [];

  return row.sessionUpdate === 'agent_message' && row.state === 'settled'
    ? messageImages(row.content, row.id)
    : contentImages(row.id, row.content);
};

type ImagesOf = (item: FeedViewItem) => PageImage[];

// Each kind of item that holds images: a message, a child's reply, a result sent to the parent, and Tool calls alone or grouped.
const imageSources: ImagesOf[] = [
  (item) => (item.type === 'row' ? rowImages(item.row) : []),
  (item) =>
    item.type === 'child_reply'
      ? contentImages(item.row.id, item.row.content)
      : [],
  (item) =>
    item.type === 'parent_result' ? contentImages(item.id, item.content) : [],
  (item) => (item.type === 'group' ? groupImages(item) : []),
  (item) =>
    item.type === 'tool_call' || item.type === 'exploration'
      ? activityImages(item)
      : [],
];

const itemImages: ImagesOf = (item) =>
  imageSources.flatMap((imagesOf) => imagesOf(item));

// Every image the loaded Feed holds, once each and in Feed order: what Left and Right step through while one is open.
export const feedImages = (items: readonly FeedViewItem[]): PageImage[] =>
  items.flatMap(itemImages);

// Which way an arrow key steps: back to the image before, or on to the one after.
export type ImageStep = -1 | 1;

// The image `by` places from `open` in the Feed, or `open` itself at either end and once the Feed no longer holds it.
export function imageBeside(
  items: readonly FeedViewItem[],
  open: PageImage,
  by: ImageStep,
): PageImage {
  const images = feedImages(items);
  const index = images.findIndex((image) => image.key === open.key);

  return (index === -1 ? undefined : images[index + by]) ?? open;
}

// The images an open image swipes between, and the place of the shown one among them.
export interface ImagePages {
  images: readonly PageImage[];
  index: number;
}

// The loaded Feed's images, opened at `open`; `open` alone once the Feed no longer holds it.
export function imagePages(
  items: readonly FeedViewItem[],
  open: PageImage,
): ImagePages {
  const images = feedImages(items);
  const index = images.findIndex((image) => image.key === open.key);

  return index === -1 ? { images: [open], index: 0 } : { images, index };
}
