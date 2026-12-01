import type { ImageSize } from '../hooks/use-open-image-style';

export interface OpenImageProps {
  // Names the image to a screen reader, and the dialog it opens in.
  label: string;
  size?: ImageSize;
  uri: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
