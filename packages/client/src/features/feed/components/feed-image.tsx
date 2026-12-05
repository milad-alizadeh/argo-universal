import type { ImageContent } from '@repo/contracts';
import type * as React from 'react';
import { createContext, useContext, useState } from 'react';
import {
  MediaThumbnail,
  type ThumbnailSize,
} from '#lib/product/media-thumbnail';
import { type ImageUrl, useBlobRefSource } from '../hooks/use-blob-uri';
import { imageLabel } from '../view/image-label';
import type { KeyedImage } from '../view/keyed-image';
import { OpenImage } from './open-image';

export const FeedImageUrlContext = createContext<ImageUrl | null>(null);

// Opens an image over the Feed it is drawn in; null where an image is drawn outside a Feed.
export const OpenFeedImageContext = createContext<
  ((image: KeyedImage) => void) | null
>(null);

function useImageUrl(imageUrl: ImageUrl | undefined): ImageUrl {
  const feedImageUrl = useContext(FeedImageUrlContext);
  const loadImage = imageUrl ?? feedImageUrl;

  if (!loadImage)
    throw new Error('Feed images need the Server Blob URL resolver.');

  return loadImage;
}

interface ImageSourceProps {
  image: ImageContent;
  uri: string;
  unavailable?: boolean;
}

// `feed` sits in a message; `row` ends a Tool call row; `stack` overlaps in a group header.
export type FeedImageSize = ThumbnailSize;

interface ThumbnailProps extends ImageSourceProps {
  size: FeedImageSize;
  onPress: () => void;
}

function thumbnailLabel(image: ImageContent): string {
  const label = imageLabel(image);

  return label ? `Open image, ${label}` : 'Open image';
}

function ImageThumbnail(props: ThumbnailProps): React.JSX.Element {
  const name = imageLabel(props.image) ?? 'Image';

  return (
    <MediaThumbnail
      name={name}
      uri={props.uri}
      unavailable={props.unavailable}
      size={props.size}
      action={{
        label: thumbnailLabel(props.image),
        unavailableLabel: `${name}, image unavailable`,
        onPress: props.onPress,
      }}
    />
  );
}

interface FeedImageProps {
  image: ImageContent;
  // Where the Feed holds the image, so it opens among the Feed's other images; without one it opens alone.
  imageKey?: string;
  imageUrl?: ImageUrl;
  size?: FeedImageSize;
}

type ThumbnailSource = Omit<ThumbnailProps, 'onPress'>;

// An image drawn outside a Feed, or one the Feed does not list, opens in a dialog of its own.
function LoneImage(props: ThumbnailSource): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <>
      <ImageThumbnail
        key={props.uri}
        {...props}
        onPress={() => setOpen(true)}
      />
      <OpenImage
        open={open}
        onOpenChange={setOpen}
        image={props.image}
        uri={props.uri}
      />
    </>
  );
}

// The Feed's opener for a listed image, or none for one that opens alone.
function useOpenInFeed(
  image: ImageContent,
  key: string | undefined,
): (() => void) | undefined {
  const openInFeed = useContext(OpenFeedImageContext);

  if (!openInFeed || key === undefined) return undefined;

  return () => openInFeed({ key, image });
}

export function FeedImage({
  image,
  imageKey,
  imageUrl,
  size = 'feed',
}: FeedImageProps): React.JSX.Element {
  const openInFeed = useOpenInFeed(image, imageKey);
  const uri = useBlobRefSource(useImageUrl(imageUrl), image.blob);
  const source = { image, uri: uri ?? '', unavailable: uri === null, size };

  return openInFeed ? (
    <ImageThumbnail key={source.uri} {...source} onPress={openInFeed} />
  ) : (
    <LoneImage {...source} />
  );
}
