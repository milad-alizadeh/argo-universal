import type { ImageContent } from '@repo/contracts';
import { ImageUnavailable } from '@repo/kit/primitives/content/image';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import type * as React from 'react';
import { createContext, useContext, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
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
export type FeedImageSize = 'feed' | 'grid' | 'row' | 'stack';

interface ThumbnailProps extends ImageSourceProps {
  size: FeedImageSize;
  onPress: () => void;
}

// A stack's card ring keeps overlapping thumbnails apart; the hairline edge sits inside it.
const thumbnailClassNames: Record<FeedImageSize, string> = {
  feed: 'h-21 w-30 rounded-lg',
  grid: 'h-21 w-full rounded-lg',
  row: 'size-7.5 rounded-sm',
  stack: 'size-7 rounded-sm border-2 border-card',
};

// Every image thumbnail draws a hairline over its edge, so a white image still shows where it ends.
const edgeClassNames: Record<FeedImageSize, string> = {
  feed: 'rounded-lg',
  grid: 'rounded-lg',
  row: 'rounded-sm',
  stack: 'rounded-xs',
};

const edgeClassName = (size: FeedImageSize): string =>
  `pointer-events-none absolute inset-0 border border-border ${edgeClassNames[size]}`;

const thumbnailClassName = (size: FeedImageSize): string =>
  `shrink-0 overflow-hidden bg-muted ${thumbnailClassNames[size]}`;

function thumbnailLabel(image: ImageContent): string {
  const label = imageLabel(image);

  return label ? `Open image, ${label}` : 'Open image';
}

function ImageThumbnail(props: ThumbnailProps): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const unavailable = failed || props.unavailable;
  const source = { uri: props.uri };

  return (
    <Pressable
      role="button"
      aria-label={
        unavailable
          ? `${imageLabel(props.image) ?? 'Image'}, image unavailable`
          : thumbnailLabel(props.image)
      }
      disabled={unavailable || !loaded}
      onPress={props.onPress}
      className={thumbnailClassName(props.size)}
    >
      {!unavailable && props.uri ? (
        <Image
          source={source}
          resizeMode="cover"
          className="size-full"
          onError={() => setFailed(true)}
          onLoad={() => setLoaded(true)}
        />
      ) : null}
      {unavailable && <ImageUnavailable />}
      {!unavailable && !loaded && (
        <View className="absolute inset-0 items-center justify-center">
          <Spinner accessibilityLabel="Loading image" />
        </View>
      )}
      <View aria-hidden className={edgeClassName(props.size)} />
    </Pressable>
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
