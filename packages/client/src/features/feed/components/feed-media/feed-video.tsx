import type { BlobRef } from '@repo/contracts';
import type * as React from 'react';
import { useState } from 'react';
import { drawsFirstFrame } from '../../../../lib/product/first-frame';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type {
  FeedVideoSource,
  HostedProvider,
} from '../../view/feed-media-links';
import { OpenVideo } from './open-video';
import type { PlayableVideo } from './open-video-props';
import { VideoThumbnail } from './video-thumbnail';

const providerNames: Record<HostedProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  loom: 'Loom',
};

// A stored video, playing from the Server's range route; a paired Server's arrives first, so the player waits for it.
function OpenStoredVideo({
  open,
  blob,
  name,
  onClose,
}: {
  open: boolean;
  blob: BlobRef | undefined;
  name: string;
  onClose: () => void;
}): React.JSX.Element {
  // Only an opened player asks for the file, so a closed one starts no read.
  const uri = useFeedMedia().useVideoUri(open ? blob : undefined);

  return (
    <OpenVideo
      open={open}
      name={name}
      video={{ kind: 'file', uri }}
      onClose={onClose}
    />
  );
}

interface StoredVideoProps {
  blob: BlobRef | undefined;
  name: string;
}

/*
 * A video the Server holds: its poster is a frame the Server made from the file. When it could make none, the video's own
 * first frame draws instead, read from the start of the file.
 */
function StoredVideo({ blob, name }: StoredVideoProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const media = useFeedMedia();
  const posterBlob = media.useVideoPoster(blob);
  const poster = media.useImageSource(posterBlob ?? undefined);

  const showsFirstFrame =
    posterBlob === null && blob !== undefined && drawsFirstFrame(blob.mime);

  const firstFrameUri = media.useVideoStart(showsFirstFrame ? blob : undefined);

  return (
    <>
      <VideoThumbnail
        name={name}
        poster={poster}
        firstFrame={
          showsFirstFrame && firstFrameUri !== null ? firstFrameUri : undefined
        }
        unavailable={
          posterBlob === null && (!showsFirstFrame || firstFrameUri === null)
        }
        onPress={blob ? () => setOpen(true) : undefined}
      />
      <OpenStoredVideo
        open={open}
        blob={blob}
        name={name}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/*
 * A file an Agent named on the Server Device plays once the Server has copied it into a Blob. One it will not read keeps
 * its name card, so the row keeps its height, and does not open.
 */
function LocalVideo({
  path,
  name,
}: {
  path: string;
  name: string;
}): React.JSX.Element {
  const local = useFeedMedia().useLocalMedia(path);

  return local === null ? (
    <VideoThumbnail name={name} unavailable />
  ) : (
    <StoredVideo blob={local?.blob} name={name} />
  );
}

interface OpenableVideoProps {
  name: string;
  poster?: string | null;
  caption?: string;
  video: PlayableVideo;
}

// A video on the web, opened by its address.
function OpenableVideo(props: OpenableVideoProps): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <>
      <VideoThumbnail
        name={props.name}
        poster={props.poster}
        caption={props.caption}
        onPress={() => setOpen(true)}
      />
      <OpenVideo
        open={open}
        name={props.name}
        video={props.video}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

type HostedSource = Extract<FeedVideoSource, { kind: 'hosted' }>;

// A video site's link: the Server's link preview gives its title and poster, so the site hears nothing until it plays.
function HostedVideo({ source }: { source: HostedSource }): React.JSX.Element {
  const media = useFeedMedia();
  const preview = media.useHostedPreview(source.href);
  const poster = media.useImageSource(preview?.image);
  const provider = providerNames[source.provider];

  return (
    <OpenableVideo
      name={preview?.title ?? provider}
      poster={poster}
      caption={preview?.title ? provider : undefined}
      video={{ kind: 'embed', embedUrl: source.embedUrl, href: source.href }}
    />
  );
}

// One video in the Feed, as a poster that opens the player full screen. Nothing plays, and no player exists, until it is pressed.
export function FeedVideo({
  source,
}: {
  source: FeedVideoSource;
}): React.JSX.Element | null {
  switch (source.kind) {
    case 'blob':
      return <StoredVideo blob={source.blob} name={source.name} />;
    case 'local':
      return <LocalVideo path={source.path} name={source.name} />;
    case 'hosted':
      return <HostedVideo source={source} />;
    case 'direct':
      return (
        <OpenableVideo
          name={source.name}
          video={{ kind: 'file', uri: source.href }}
        />
      );
  }
}
