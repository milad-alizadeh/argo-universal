import { ImageUnavailable } from '@repo/kit/primitives/content/image';
import { Image } from 'expo-image';
import type * as React from 'react';
import { useContext, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type { ImageSize } from '../../hooks/use-open-image-style';
import type { FeedImageSource } from '../../view/feed-media-links';
import type { NamedImage } from '../../view/keyed-image';
import { namedImageKey } from '../../view/message-images';
import { OpenFeedImageContext } from '../feed-image';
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
  // Where the Feed lists the image, so it opens among the Feed's other images.
  named?: Omit<NamedImage, 'size'>;
  onError?: () => void;
}

// A press opens the image among the Feed's others where it is listed, else in a lightbox of its own.
function useCardPress(
  named: ImageCardProps['named'],
  size: ImageSize | undefined,
  openAlone: () => void,
): () => void {
  const openInFeed = useContext(OpenFeedImageContext);

  return () =>
    openInFeed && named ? openInFeed({ ...named, size }) : openAlone();
}

/*
 * An image by its address, kept in the Device's image cache. Until it loads, and for good when it cannot, its name
 * stands in and it does not open. A press opens it in the lightbox.
 */
function ImageCard(props: ImageCardProps): React.JSX.Element {
  const { name, uri, unavailable, inGrid, named, onError } = props;
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<ImageSize>();
  const broken = Boolean(unavailable) || failed;
  const drawn = uri !== '' && !broken;
  const press = useCardPress(named, size, () => setOpen(true));

  return (
    <>
      <Pressable
        role="button"
        aria-label={
          broken ? `${name}, image unavailable` : `Open image, ${name}`
        }
        disabled={!drawn || !size}
        onPress={press}
        className={`${thumbnailClassName} ${inGrid ? 'w-full' : 'w-30'}`}
      >
        {drawn ? (
          <Image
            source={uri}
            contentFit="cover"
            accessible={false}
            recyclingKey={uri}
            style={fill}
            onError={onError ?? (() => setFailed(true))}
            onLoad={({ source }) => {
              setSize({ width: source.width, height: source.height });
            }}
          />
        ) : null}
        {broken && <ImageUnavailable />}
        {!size && <NameCard name={name} />}
        <View
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-lg border border-border"
        />
      </Pressable>
      {open && size && (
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

function MessageImage({
  rowId,
  source,
  inGrid,
}: {
  rowId: string;
  source: FeedImageSource;
  inGrid?: boolean;
}): React.JSX.Element {
  const online = source.kind === 'web-image';
  const href = source.kind === 'web-image' ? source.href : source.path;
  const { name } = source;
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
      named={{ key: namedImageKey(rowId, source), rowId, source }}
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
  if (rowId)
    return <MessageImage rowId={rowId} source={source} inGrid={inGrid} />;

  return source.kind === 'web-image' ? (
    <ImageCard name={source.name} uri={source.href} inGrid={inGrid} />
  ) : (
    <LocalImage path={source.path} name={source.name} inGrid={inGrid} />
  );
}
