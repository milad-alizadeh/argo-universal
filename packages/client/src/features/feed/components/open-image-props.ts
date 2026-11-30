import type { ImageSourceProps } from './feed-image';

export interface OpenImageProps extends ImageSourceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
