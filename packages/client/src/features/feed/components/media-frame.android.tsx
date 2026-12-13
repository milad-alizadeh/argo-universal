import { MediaAppBar } from '@repo/kit/primitives/native/media-app-bar';
import type { JSX } from 'react';
import type { MediaFrameProps } from './media-frame';

// Android dialogs live outside the activity's fragment stack.
export function MediaFrame({
  children,
  title,
  barHidden = false,
  onClose,
}: MediaFrameProps): JSX.Element {
  return (
    <>
      {!barHidden && <MediaAppBar title={title} onClose={onClose} />}
      {children}
    </>
  );
}
