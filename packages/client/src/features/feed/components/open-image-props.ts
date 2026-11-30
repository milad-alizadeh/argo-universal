import type { ImageContent } from '@repo/contracts';

export interface OpenImageProps {
  image: ImageContent;
  uri: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}
