import type { BlobRef, VideoFacts } from '@repo/contracts';
import type * as React from 'react';
import { useState } from 'react';
import { useFeedMedia } from '../../hooks/feed-media-context';
import type {
  FeedVideoSource,
  HostedProvider,
} from '../../view/feed-media-links';
import { OpenVideo } from './open-video';
import type { PlayableVideo } from './open-video-props';
import { type VideoOrientation, VideoThumbnail } from './video-thumbnail';

const providerNames: Record<HostedProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  loom: 'Loom',
  dailymotion: 'Dailymotion',
  streamable: 'Streamable',
};

// Wider than this is landscape and narrower than its inverse is portrait; a near-square video draws square.
const squareTolerance = 1.15;

function orientationOf(facts: VideoFacts | undefined): VideoOrientation {
  if (!facts?.width || !facts.height) return 'landscape';
  const ratio = facts.width / facts.height;

  if (ratio > squareTolerance) return 'landscape';

  return ratio < 1 / squareTolerance ? 'portrait' : 'square';
}

// A stored video, playing from the Server's range route; a paired Server's arrives first, so the player waits for it.
function OpenStoredVideo({
  blob,
  name,
  onClose,
}: {
  blob: BlobRef | undefined;
  name: string;
  onClose: () => void;
}): React.JSX.Element {
  const uri = useFeedMedia().useVideoUri(blob);

  return (
    <OpenVideo name={name} video={{ kind: 'file', uri }} onClose={onClose} />
  );
}

interface StoredVideoProps {
  blob: BlobRef | undefined;
  name: string;
}

// A video the Server holds: its poster, length and orientation come from the Server, which reads them from the file.
function StoredVideo({ blob, name }: StoredVideoProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const media = useFeedMedia();
  const facts = media.useVideoFacts(blob);
  const poster = media.useImageUri(facts?.poster ?? undefined);

  return (
    <>
      <VideoThumbnail
        name={name}
        poster={poster}
        durationSeconds={facts?.durationSeconds}
        orientation={orientationOf(facts)}
        onPress={() => setOpen(true)}
      />
      {open && (
        <OpenStoredVideo
          blob={blob}
          name={name}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/*
 * A file an Agent named on the Server Device plays once the Server has copied it into a Blob. One it will not read keeps
 * its name card, so the row keeps its height (ADR-0069), and does not open.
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
    <VideoThumbnail name={name} orientation="landscape" />
  ) : (
    <StoredVideo blob={local?.blob} name={name} />
  );
}

interface OpenableVideoProps {
  name: string;
  poster?: string;
  caption?: string;
  video: PlayableVideo;
}

// A video on the web: no length is known until it plays.
function OpenableVideo(props: OpenableVideoProps): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <>
      <VideoThumbnail
        name={props.name}
        poster={props.poster}
        caption={props.caption}
        orientation="landscape"
        onPress={() => setOpen(true)}
      />
      {open && (
        <OpenVideo
          name={props.name}
          video={props.video}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

type HostedSource = Extract<FeedVideoSource, { kind: 'hosted' }>;

// A video site's link: the Server's link preview gives its title and poster, so the site hears nothing until it plays.
function HostedVideo({ source }: { source: HostedSource }): React.JSX.Element {
  const media = useFeedMedia();
  const preview = media.useHostedPreview(source.href);
  const poster = media.useImageUri(preview?.image);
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
