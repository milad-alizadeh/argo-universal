import type * as React from 'react';
import type { FirstFrameProps } from './first-frame-props';

// The browser draws a first frame of what a page can play; one it cannot fails to load and stays unavailable.
export const drawsFirstFrame = (_mime: string): boolean => true;

/*
 * The browser draws a video's first frame itself: muted, never playing, and reading only as much of the file as that frame
 * needs, in ranges from the Server's route. The phone's is in the `.native` file.
 */
export function FirstFrame({
  uri,
  onLoad,
  onError,
}: FirstFrameProps): React.JSX.Element {
  return (
    <video
      src={uri}
      preload="metadata"
      muted
      playsInline
      aria-hidden
      tabIndex={-1}
      onLoadedData={({ currentTarget }) =>
        onLoad({
          width: currentTarget.videoWidth,
          height: currentTarget.videoHeight,
        })
      }
      onError={onError}
      className="pointer-events-none size-full object-cover"
    />
  );
}
