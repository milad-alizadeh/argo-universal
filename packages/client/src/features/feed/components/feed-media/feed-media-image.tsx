import { ImageUnavailable } from '@repo/kit/primitives/content/image';
import { Image } from 'expo-image';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type { ImageSize } from '../../hooks/use-open-image-style';
import type { FeedImageSource } from '../../view/feed-media-links';
import { OpenImage } from '../open-image';
import { NameCard } from './name-card';

// The Feed's image thumbnail, as an attached image draws.
const thumbnailClassName = 'h-21 shrink-0 overflow-hidden rounded-lg bg-muted';

const fill = { width: '100%', height: '100%' } as const;

interface ImageCardProps {
  name: string;
  // Empty until the image's address is known.
  uri: string;
  unavailable?: boolean;
  inGrid?: boolean;
  onError?: () => void;
}

/*
 * An image by its address, kept in the Device's image cache. Until it loads, and for good when it cannot, its name
 * stands in and it does not open. A press opens it in the lightbox.
 */
function ImageCard({
  name,
  uri,
  unavailable,
  inGrid,
  onError,
}: ImageCardProps): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<ImageSize>({});
  const [loaded, setLoaded] = useState(false);
  const broken = Boolean(unavailable) || failed;
  const drawn = uri !== '' && !broken;

  return (
    <>
      <Pressable
        role="button"
        aria-label={
          broken ? `${name}, image unavailable` : `Open image, ${name}`
        }
        disabled={!drawn || !loaded}
        onPress={() => setOpen(true)}
        className={`${thumbnailClassName} ${inGrid ? 'w-full' : 'w-30'}`}
      >
        {drawn ? (
          <Image
            source={uri}
            contentFit="cover"
            accessible={false}
            recyclingKey={uri}
            style={fill}
            onError={() => {
              if (onError) onError();
              else setFailed(true);
            }}
            onLoad={({ source }) => {
              setSize({ width: source.width, height: source.height });
              setLoaded(true);
            }}
          />
        ) : null}
        {broken && <ImageUnavailable />}
        {!loaded && <NameCard name={name} />}
        <View
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-lg border border-border"
        />
      </Pressable>
      {open && (
        <OpenImage
          open
          onOpenChange={setOpen}
          image={{ name, blob: size }}
          uri={uri}
        />
      )}
    </>
  );
}

/*
 * A file an Agent named on the Server Device draws once the Server has copied it into a Blob. Until then, and for good when
 * the Server will not read it, its name stands in, so the row keeps its height.
 */
function LocalImage({
  path,
  name,
  inGrid,
}: {
  path: string;
  name: string;
  inGrid?: boolean;
}): React.JSX.Element {
  const media = useFeedMedia();
  const local = media.useLocalMedia(path);

  const uri = media.useImageSource(local?.blob);

  return (
    <ImageCard
      key={uri}
      name={name}
      uri={uri ?? ''}
      unavailable={local === null || uri === null}
      inGrid={inGrid}
    />
  );
}

function PostedImage({
  rowId,
  href,
  name,
  inGrid,
  online,
}: {
  rowId: string;
  href: string;
  name: string;
  inGrid?: boolean;
  online: boolean;
}): React.JSX.Element {
  const [useServer, setUseServer] = useState(!online);
  const media = useFeedMedia();
  const stored = media.useMessageImage(useServer ? rowId : undefined, href);
  const storedUri = media.useImageSource(stored?.blob);
  const uri = useServer ? storedUri : href;

  return (
    <ImageCard
      key={uri}
      name={name}
      uri={uri ?? ''}
      unavailable={useServer && (stored === null || uri === null)}
      inGrid={inGrid}
      onError={useServer ? undefined : () => setUseServer(true)}
    />
  );
}

/*
 * An image a message names by its address or its path, drawn as an attached image is and opening in the same lightbox.
 * The Device loads an image on the web from its address itself, and asks nothing else of that site.
 */
export function FeedMediaImage({
  source,
  rowId,
  inGrid,
}: {
  source: FeedImageSource;
  rowId?: string;
  inGrid?: boolean;
}): React.JSX.Element {
  if (rowId && (source.kind === 'web-image' || source.posted))
    return (
      <PostedImage
        rowId={rowId}
        href={source.kind === 'web-image' ? source.href : source.path}
        name={source.name}
        online={source.kind === 'web-image'}
        inGrid={inGrid}
      />
    );

  return source.kind === 'web-image' ? (
    <ImageCard name={source.name} uri={source.href} inGrid={inGrid} />
  ) : (
    <LocalImage path={source.path} name={source.name} inGrid={inGrid} />
  );
}
