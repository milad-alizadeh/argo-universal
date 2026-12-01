import { useWindowDimensions } from 'react-native';

const openImageWidthFraction = 0.9;

const openImageHeightFraction = 0.8;

// An image's size in pixels, when it is known, so a dialog keeps its shape while it loads.
export interface ImageSize {
  width?: number;
  height?: number;
}

function aspectRatioOf({ width, height }: ImageSize): number {
  if (!width || !height) return 1;

  return width / height;
}

type OpenImageSize = { width: number; aspectRatio: number };

// An open image fills most of the window, as wide as its shape lets it be within the window's height.
export function useOpenImageStyle(size: ImageSize = {}): OpenImageSize {
  const window = useWindowDimensions();
  const aspectRatio = aspectRatioOf(size);

  const width = Math.min(
    window.width * openImageWidthFraction,
    window.height * openImageHeightFraction * aspectRatio,
  );

  return { width, aspectRatio };
}
