import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@repo/kit/primitives/overlays/dialog';
import type * as React from 'react';
import { Image } from 'react-native';
import { useOpenImageStyle } from '../hooks/use-open-image-style';
import { imageLabel } from '../view/image-label';
import type { OpenImageProps } from './open-image-props';

// One image at its full size, centred over the page; its title and label follow the image it is given. The phone's lightbox is in the `.native` file.
export function OpenImage({
  image,
  uri,
  ...dialog
}: OpenImageProps): React.JSX.Element {
  const label = imageLabel(image) ?? 'Image';

  return (
    <Dialog {...dialog}>
      <DialogContent className="w-auto min-w-0 gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <Image
          source={{ uri }}
          resizeMode="contain"
          accessibilityLabel={label}
          style={useOpenImageStyle(image.blob)}
        />
      </DialogContent>
    </Dialog>
  );
}
