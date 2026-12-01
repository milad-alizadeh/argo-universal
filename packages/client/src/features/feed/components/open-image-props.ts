import type { ImageContent } from '@repo/contracts';
import type { ImageUrl } from '../hooks/use-blob-uri';
import type { ImagePages } from '../view/feed-images';
import type { KeyedImage } from '../view/keyed-image';

// The images a phone's lightbox swipes between; it tells the Feed which one a swipe settles on.
export interface OpenImagePages extends ImagePages {
  imageUrl: ImageUrl;
  onSwipe: (image: KeyedImage) => void;
}

export interface OpenImageProps {
  image: ImageContent;
  uri: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Without pages the image opens alone; the web steps with its arrow keys instead.
  pages?: OpenImagePages;
}
