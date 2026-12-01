import type { ImageUrl } from '../hooks/use-blob-uri';
import type { ImagePages } from '../view/feed-images';
import type { LabelledImage } from '../view/image-label';
import type { KeyedImage } from '../view/keyed-image';

// The images an open image swipes between; it tells the Feed which one a swipe settles on.
export interface OpenImagePages extends ImagePages {
  imageUrl: ImageUrl;
  onSwipe: (image: KeyedImage) => void;
}

export interface OpenImageProps {
  // An image on the web has no Blob, only the size it loaded at.
  image: LabelledImage;
  uri: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Without pages the image opens alone.
  pages?: OpenImagePages;
}
