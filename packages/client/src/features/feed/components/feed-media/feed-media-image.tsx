import { Text } from '@repo/kit/primitives/content/text';
import { Image } from 'expo-image';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type { ImageSize } from '../../hooks/use-open-image-style';
import type { FeedImageSource } from '../../view/feed-media-links';
import { OpenImage } from '../open-image';

// The Feed's image thumbnail, as an attached image draws.
const thumbnailClassName =
  'h-21 w-30 shrink-0 overflow-hidden rounded-lg bg-muted';

const fill = { width: '100%', height: '100%' } as const;

// An image that has not loaded, or could not: its name stands in its place.
function NameCard({ name }: { name: string }): React.JSX.Element {
  return (
    <View className="absolute inset-x-2 bottom-1.5">
      <Text role="badge" tone="muted" numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

interface ImageCardProps {
  name: string;
  // Empty until the image's address is known.
  uri: string;
}

/*
 * An image by its address, kept in the Device's image cache. Until it loads, and for good when it cannot, its name
 * stands in and it does not open. A press opens it in the lightbox.
 */
function ImageCard({ name, uri }: ImageCardProps): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<ImageSize>({});
  const drawn = uri !== '' && !failed;

  return (
    <>
      <Pressable
        role="button"
        aria-label={`Open image, ${name}`}
        disabled={!drawn}
        onPress={() => setOpen(true)}
        className={thumbnailClassName}
      >
        {drawn ? (
          <Image
            source={uri}
            contentFit="cover"
            accessible={false}
            recyclingKey={uri}
            style={fill}
            onError={() => setFailed(true)}
            onLoad={({ source }) =>
              setSize({ width: source.width, height: source.height })
            }
          />
        ) : (
          <NameCard name={name} />
        )}
        <View
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-lg border border-border"
        />
      </Pressable>
      {open && (
        <OpenImage
          open
          onOpenChange={setOpen}
          label={name}
          size={size}
          uri={uri}
        />
      )}
    </>
  );
}

/*
 * A file an Agent named on the Server Device draws once the Server has copied it into a Blob. Until then, and for good when
 * the Server will not read it, its name stands in, so the row keeps its height (ADR-0069).
 */
function LocalImage({
  path,
  name,
}: {
  path: string;
  name: string;
}): React.JSX.Element {
  const media = useFeedMedia();
  const local = media.useLocalMedia(path);

  return <ImageCard name={name} uri={media.useImageUri(local?.blob)} />;
}

/*
 * An image a message names by its address or its path, drawn as an attached image is and opening in the same lightbox.
 * The Device loads an image on the web from its address itself, and asks nothing else of that site.
 */
export function FeedMediaImage({
  source,
}: {
  source: FeedImageSource;
}): React.JSX.Element {
  return source.kind === 'web-image' ? (
    <ImageCard name={source.name} uri={source.href} />
  ) : (
    <LocalImage path={source.path} name={source.name} />
  );
}
