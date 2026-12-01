import type * as React from 'react';
import type { HostedPlayerProps } from './hosted-player-props';

// A browser draws the video site's player in a frame; the site's own controls and fullscreen button come with it.
export function HostedPlayer({
  embedUrl,
}: HostedPlayerProps): React.JSX.Element {
  return (
    <iframe
      src={embedUrl}
      title="Video player"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="size-full border-0"
    />
  );
}

export default HostedPlayer;
