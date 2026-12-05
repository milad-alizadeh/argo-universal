import type * as React from 'react';
import { useState } from 'react';
import { MediaThumbnail } from '#lib/product/media-thumbnail';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type { ImageSize } from '../../hooks/use-open-image-style';
import type { FeedImageSource } from '../../view/feed-media-links';
import { OpenImage } from '../open-image';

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
function ImageCard(props: ImageCardProps): React.JSX.Element {
  const { name, uri, unavailable, inGrid, onError } = props;
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<ImageSize>();

  return (
    <>
      <MediaThumbnail
        name={name}
        uri={uri}
        size={inGrid ? 'grid' : 'feed'}
        unavailable={unavailable}
        action={{
          label: `Open image, ${name}`,
          unavailableLabel: `${name}, image unavailable`,
          onPress: () => setOpen(true),
        }}
        onError={onError}
        onLoad={setSize}
      />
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
  if (rowId)
    return (
      <MessageImage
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
