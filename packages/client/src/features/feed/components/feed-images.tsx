import type * as React from 'react';
import { useCallback, useState } from 'react';
import type { ImageUrl } from '../hooks/use-blob-uri';
import { useImageStepKeys } from '../hooks/use-image-step-keys';
import {
  type ImagePages,
  type ImageStep,
  imageBeside,
  imagePages,
} from '../view/feed-images';
import type { FeedViewItem } from '../view/feed-view';
import type { KeyedImage } from '../view/keyed-image';
import { OpenFeedImageContext } from './feed-image';
import { OpenImage } from './open-image';

interface FeedImagesProps {
  items: readonly FeedViewItem[];
  imageUrl: ImageUrl;
  children: React.ReactNode;
}

interface OpenFeedImage {
  // The image last opened, kept while its dialog closes.
  shown: KeyedImage | null;
  open: boolean;
  // The Feed's images as they stood when one opened; a swipe moves through them.
  opened: ImagePages | null;
  show: (image: KeyedImage) => void;
  // A swipe settled on another image.
  onSwipe: (image: KeyedImage) => void;
  onOpenChange: (open: boolean) => void;
}

function useOpenFeedImage(items: readonly FeedViewItem[]): OpenFeedImage {
  const [shown, setShown] = useState<KeyedImage | null>(null);
  const [opening, setOpening] = useState<KeyedImage | null>(null);
  const [opened, setOpened] = useState<ImagePages | null>(null);
  const [open, onOpenChange] = useState(false);

  const show = useCallback((image: KeyedImage): void => {
    setShown(image);
    setOpening(image);
    onOpenChange(true);
  }, []);

  /*
   * The Feed's images are read once, as one opens, not on every Feed update: the pages hold still
   * under a swipe while the Agent writes, and through the dialog's fade-out.
   */
  if (opening) {
    setOpening(null);
    setOpened(imagePages(items, opening));
  }

  // Left and Right read the Feed's images only when a key is pressed.
  useImageStepKeys(open, (by: ImageStep): void =>
    setShown((image) => image && imageBeside(items, image, by)),
  );

  return { shown, open, opened, show, onSwipe: setShown, onOpenChange };
}

interface ShownImageProps
  extends Omit<OpenFeedImage, 'show'>, Pick<FeedImagesProps, 'imageUrl'> {}

// The opened pages, at the shown image's place among them; none once a key steps to an image that arrived after.
function shownPages(
  opened: ImagePages | null,
  shown: KeyedImage,
): ImagePages | undefined {
  const index = opened?.images.findIndex(({ key }) => key === shown.key) ?? -1;

  return opened && index !== -1 ? { images: opened.images, index } : undefined;
}

// The image last opened, at its full size; it stays drawn while its dialog closes.
function ShownImage({
  shown,
  opened,
  imageUrl,
  onSwipe,
  ...dialog
}: ShownImageProps): React.JSX.Element | null {
  if (!shown) return null;

  const pages = shownPages(opened, shown);

  return (
    <OpenImage
      {...dialog}
      image={shown.image}
      uri={imageUrl(shown.image.blob)}
      pages={pages && { ...pages, imageUrl, onSwipe }}
    />
  );
}

/*
 * The one open image of a Feed, held above its list: it outlives the row it was opened from, and
 * Left and Right step through every image the loaded Feed holds, drawn or not.
 */
export function FeedImages(props: FeedImagesProps): React.JSX.Element {
  const { show, ...image } = useOpenFeedImage(props.items);

  return (
    <OpenFeedImageContext.Provider value={show}>
      {props.children}
      <ShownImage {...image} imageUrl={props.imageUrl} />
    </OpenFeedImageContext.Provider>
  );
}
