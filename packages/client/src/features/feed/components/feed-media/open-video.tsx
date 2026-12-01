import { Dialog, DialogContent } from '@repo/kit/primitives/overlays/dialog';
import type * as React from 'react';
import HostedPlayer from './hosted-player';
import type { OpenVideoProps, PlayableVideo } from './open-video-props';
import { StayAwake } from './stay-awake';

// A browser plays a video in a 16:9 frame, as wide as the window allows up to a large screen's width.
const frameClassName = 'aspect-video w-240 max-w-full bg-scrim';

function Played({
  video,
  name,
}: {
  video: PlayableVideo;
  name: string;
}): React.JSX.Element {
  if (video.kind === 'embed')
    return <HostedPlayer embedUrl={video.embedUrl} href={video.href} />;

  return (
    // oxlint-disable-next-line jsx-a11y/media-has-caption -- a Feed video carries no captions.
    <video
      src={video.uri === '' ? undefined : video.uri}
      aria-label={name}
      controls
      autoPlay
      playsInline
      className="size-full object-contain"
    />
  );
}

// The browser's player in a dialog over the page, playing at once. The phone's full-screen player is in the `.native` file.
export function OpenVideo({
  open,
  name,
  video,
  onClose,
}: OpenVideoProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={(opened) => opened || onClose()}>
      <DialogContent size="fit" accessibilityLabel={name}>
        <div className={frameClassName}>
          {open && (
            <>
              <StayAwake />
              <Played video={video} name={name} />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
