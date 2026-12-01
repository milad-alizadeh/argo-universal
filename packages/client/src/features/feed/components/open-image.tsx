import { Dialog, DialogContent } from '@repo/kit/primitives/overlays/dialog';
import type * as React from 'react';
import { Image } from 'react-native';
import { useOpenImageStyle } from '../hooks/use-open-image-style';
import type { OpenImageProps } from './open-image-props';

// One image at its full size, centred over the page; its label names the dialog. The phone's lightbox is in the `.native` file.
export function OpenImage({
  label,
  size,
  uri,
  ...dialog
}: OpenImageProps): React.JSX.Element {
  return (
    <Dialog {...dialog}>
      <DialogContent size="fit" accessibilityLabel={label}>
        <Image
          source={{ uri }}
          resizeMode="contain"
          accessibilityLabel={label}
          style={useOpenImageStyle(size)}
        />
      </DialogContent>
    </Dialog>
  );
}
