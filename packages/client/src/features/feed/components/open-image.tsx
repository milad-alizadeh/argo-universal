import { Dialog, DialogContent } from '@repo/kit/primitives/overlays/dialog';
import type * as React from 'react';
import { useEffect, useRef } from 'react';
import {
  FlatList,
  type FlatListProps,
  Image,
  type ListRenderItem,
  View,
} from 'react-native';
import type { ImageUrl } from '../hooks/use-blob-uri';
import { useOpenImageStyle } from '../hooks/use-open-image-style';
import { usePageUri } from '../hooks/use-page-uri';
import { imageLabel, type LabelledImage } from '../view/image-label';
import { type PageImage, pageImage } from '../view/keyed-image';
import type { OpenImagePages, OpenImageProps } from './open-image-props';

const labelOf = (image: LabelledImage): string => imageLabel(image) ?? 'Image';

// The open image at its full size, centred over the page; its label names the dialog. The phone's lightbox is in the `.native` file.
export function OpenImage({
  image,
  uri,
  pages,
  ...dialog
}: OpenImageProps): React.JSX.Element {
  const label = labelOf(image);
  const frame = useOpenImageStyle(image.blob);

  return (
    <Dialog {...dialog}>
      <DialogContent size="fit" accessibilityLabel={label}>
        {pages ? (
          <ImageStrip
            key={`${frame.width}:${frame.aspectRatio}`}
            {...pages}
            frame={frame}
          />
        ) : (
          <Image
            source={{ uri }}
            resizeMode="contain"
            accessibilityLabel={label}
            style={frame}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface Frame {
  width: number;
  aspectRatio: number;
}

interface ImageStripProps extends OpenImagePages {
  frame: Frame;
}

const keyOf = (page: PageImage): string => page.key;

type Settle = NonNullable<FlatListProps<PageImage>['onViewableItemsChanged']>;

// A page counts as shown once the scroll has snapped it whole into the frame.
const snapped = { itemVisiblePercentThreshold: 100 };

interface StripPlace {
  list: React.RefObject<FlatList<PageImage> | null>;
  settle: Settle;
}

// A settled scroll tells the Feed which image it shows; a key that moves the shown image scrolls the strip there.
function useStripPlace(
  images: readonly PageImage[],
  index: number,
  onSwipe: (image: PageImage) => void,
): StripPlace {
  const list = useRef<FlatList<PageImage>>(null);
  // The page the strip last settled on or was sent to.
  const settledAt = useRef(index);

  useEffect(() => {
    if (index === settledAt.current) return;
    settledAt.current = index;
    list.current?.scrollToIndex({ index, animated: true });
  }, [index]);

  const settle: Settle = ({ viewableItems }) => {
    const at = viewableItems[0]?.index;
    const image = at == null ? undefined : images[at];

    if (at == null || !image || at === settledAt.current) return;
    settledAt.current = at;
    onSwipe(image);
  };

  return { list, settle };
}

/*
 * The shown image's frame scrolls sideways through the others: a trackpad or a touch swipe follows the
 * fingers and snaps a page at a time, and Left and Right scroll it a page. Keyed on the frame's shape,
 * so it draws again only when the image it settles on has another shape.
 */
function ImageStrip({
  images,
  index,
  imageUrl,
  onSwipe,
  frame,
}: ImageStripProps): React.JSX.Element {
  const { list, settle } = useStripPlace(images, index, onSwipe);
  // Whole pixels, so a snapped page shows whole and counts as settled.
  const width = Math.round(frame.width);
  const page = { width, height: Math.round(width / frame.aspectRatio) };

  const renderItem: ListRenderItem<PageImage> = ({ item, index: at }) => (
    <StripPage
      page={item}
      imageUrl={imageUrl}
      shown={at === index}
      size={page}
    />
  );

  return (
    <FlatList
      ref={list}
      data={images}
      keyExtractor={keyOf}
      renderItem={renderItem}
      horizontal
      pagingEnabled
      initialScrollIndex={index}
      getItemLayout={(_, at) => ({
        length: page.width,
        offset: page.width * at,
        index: at,
      })}
      initialNumToRender={1}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      viewabilityConfig={snapped}
      onViewableItemsChanged={settle}
      style={page}
    />
  );
}

interface StripPageProps {
  page: PageImage;
  imageUrl: ImageUrl;
  shown: boolean;
  size: { width: number; height: number };
}

// The pages beside the shown one are hidden from screen readers, so the dialog names only the image it shows.
function StripPage({
  page,
  imageUrl,
  shown,
  size,
}: StripPageProps): React.JSX.Element {
  const uri = usePageUri(imageUrl, page);

  return (
    <View aria-hidden={!shown} style={size}>
      <Image
        source={{ uri }}
        resizeMode="contain"
        accessibilityLabel={labelOf(pageImage(page))}
        style={size}
      />
    </View>
  );
}
