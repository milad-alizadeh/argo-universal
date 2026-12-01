import type { ImageContent } from '@repo/contracts';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { useRef, useState } from 'react';
import {
  FlatList,
  Image,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type ImageUrl, useBlobUri } from '../hooks/use-blob-uri';
import { imageLabel } from '../view/image-label';
import type { KeyedImage } from '../view/keyed-image';
import type { OpenImagePages, OpenImageProps } from './open-image-props';

// iOS zooms a ScrollView's content by pinching; Android ignores the zoom props.
const maximumZoomScale = 4;

// The close button sits this far below the safe area's top edge.
const closeButtonGap = 8;

/*
 * The phone's lightbox: the image fills the whole screen on black, as wide or as tall as its shape lets it be.
 * Opened among other images, it swipes left and right between them a page at a time, as Photos does.
 * A tap on the unzoomed image or the black around it, the close button, Back and the system's escape gesture all close it.
 */
export function OpenImage({
  image,
  uri,
  open,
  onOpenChange,
  pages,
}: OpenImageProps): React.JSX.Element {
  const close = (): void => onOpenChange(false);

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        role="dialog"
        aria-modal
        className="flex-1 bg-scrim"
        onAccessibilityEscape={close}
      >
        {pages ? (
          <ImagePager {...pages} onPress={close} />
        ) : (
          <ZoomableImage uri={uri} label={labelOf(image)} onPress={close} />
        )}
        <CloseButton onPress={close} />
      </View>
    </Modal>
  );
}

const labelOf = (image: ImageContent): string => imageLabel(image) ?? 'Image';

interface ImagePagerProps extends OpenImagePages {
  onPress: () => void;
}

const keyOf = (page: KeyedImage): string => page.key;

/*
 * A horizontal paging list, one screen-wide page per image, opened at the tapped one. Only the pages
 * beside the one shown are drawn, and each loads its own image. When a swipe settles, the Feed hears
 * which image is shown.
 */
function ImagePager({
  images,
  index,
  imageUrl,
  onShow,
  onPress,
}: ImagePagerProps): React.JSX.Element {
  const { width } = useWindowDimensions();
  // The list opens at the tapped image once; later swipes move it, not this.
  const [initialIndex] = useState(index);

  const renderItem: ListRenderItem<KeyedImage> = ({ item }) => (
    <ImagePage image={item.image} imageUrl={imageUrl} onPress={onPress} />
  );

  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const shown = images[Math.round(event.nativeEvent.contentOffset.x / width)];

    if (shown) onShow(shown);
  };

  return (
    <FlatList
      data={images}
      keyExtractor={keyOf}
      renderItem={renderItem}
      horizontal
      pagingEnabled
      initialScrollIndex={initialIndex}
      getItemLayout={(_, at) => ({
        length: width,
        offset: width * at,
        index: at,
      })}
      initialNumToRender={1}
      maxToRenderPerBatch={2}
      windowSize={3}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      showsHorizontalScrollIndicator={false}
      onMomentumScrollEnd={settle}
    />
  );
}

interface ImagePageProps {
  image: ImageContent;
  imageUrl: ImageUrl;
  onPress: () => void;
}

function ImagePage(props: ImagePageProps): React.JSX.Element {
  return (
    <ZoomableImage
      uri={useBlobUri(props.imageUrl, props.image)}
      label={labelOf(props.image)}
      onPress={props.onPress}
    />
  );
}

interface ZoomableImageProps {
  uri: string;
  label: string;
  onPress: () => void;
}

// A tap closes the lightbox only at the image's own size, so a tap while zoomed in does not lose the place.
interface TapCloses {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onPress: () => void;
}

function useTapCloses(close: () => void): TapCloses {
  const zoom = useRef(1);

  return {
    onScroll: (event) => {
      zoom.current = event.nativeEvent.zoomScale ?? 1;
    },
    onPress: () => {
      if (zoom.current <= 1) close();
    },
  };
}

function ZoomableImage(props: ZoomableImageProps): React.JSX.Element {
  const window = useWindowDimensions();
  const size = { width: window.width, height: window.height };
  const tap = useTapCloses(props.onPress);

  return (
    <ScrollView
      maximumZoomScale={maximumZoomScale}
      minimumZoomScale={1}
      centerContent
      bouncesZoom
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={size}
      onScroll={tap.onScroll}
      scrollEventThrottle={16}
    >
      <Pressable accessible={false} onPress={tap.onPress} style={size}>
        <Image
          source={{ uri: props.uri }}
          resizeMode="contain"
          accessibilityLabel={props.label}
          style={size}
        />
      </Pressable>
    </ScrollView>
  );
}

function CloseButton(props: { onPress: () => void }): React.JSX.Element {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="absolute right-4"
      style={{ top: insets.top + closeButtonGap }}
    >
      <IconButton
        icon="close"
        glassTint="dark"
        accessibilityLabel="Close"
        onPress={props.onPress}
      />
    </View>
  );
}
