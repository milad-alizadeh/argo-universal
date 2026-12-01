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
  // Where `shown` sat among the Feed's images when it opened; a phone swipes from there.
  opened: ImagePages | null;
  show: (image: KeyedImage) => void;
  // A swipe settled on another image.
  onShow: (image: KeyedImage) => void;
  onOpenChange: (open: boolean) => void;
}

function useOpenFeedImage(items: readonly FeedViewItem[]): OpenFeedImage {
  const [shown, setShown] = useState<KeyedImage | null>(null);
  const [openedAt, setOpenedAt] = useState<KeyedImage | null>(null);
  const [open, onOpenChange] = useState(false);

  const show = useCallback((image: KeyedImage): void => {
    setShown(image);
    setOpenedAt(image);
    onOpenChange(true);
  }, []);

  // Left and Right read the Feed's images only when a key is pressed.
  useImageStepKeys(open, (by: ImageStep): void =>
    setShown((image) => image && imageBeside(items, image, by)),
  );

  // Read once an image has opened, and kept while its dialog fades out, so the page shown does not change under it.
  const opened = openedAt ? imagePages(items, openedAt) : null;

  return { shown, open, opened, show, onShow: setShown, onOpenChange };
}

interface ShownImageProps
  extends Omit<OpenFeedImage, 'show'>, Pick<FeedImagesProps, 'imageUrl'> {}

// The image last opened, at its full size; it stays drawn while its dialog closes.
function ShownImage({
  shown,
  opened,
  imageUrl,
  onShow,
  ...dialog
}: ShownImageProps): React.JSX.Element | null {
  return shown ? (
    <OpenImage
      {...dialog}
      image={shown.image}
      uri={imageUrl(shown.image.blob)}
      pages={opened ? { ...opened, imageUrl, onShow } : undefined}
    />
  ) : null;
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
