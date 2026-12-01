// What an opened video plays: a file the Device's own player reads, or a video site's embedded player.
export type PlayableVideo =
  | { kind: 'file'; uri: string }
  | { kind: 'embed'; embedUrl: string; href: string };

export interface OpenVideoProps {
  name: string;
  // Empty while a paired Server's video is still arriving.
  video: PlayableVideo;
  onClose: () => void;
}
