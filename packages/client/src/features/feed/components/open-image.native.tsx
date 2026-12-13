import type * as React from 'react';
import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StatusBar,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  type TapGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import type { ImageUrl } from '../hooks/use-blob-uri';
import { usePageUri } from '../hooks/use-page-uri';
import { imageLabel, type LabelledImage } from '../view/image-label';
import { type PageImage, pageImage } from '../view/keyed-image';
import { MediaModal } from './media-modal.native';
import type { OpenImagePages, OpenImageProps } from './open-image-props';

// iOS zooms a ScrollView's content by pinching; Android ignores the zoom props.
const maximumZoomScale = 4;

// How far a finger may travel, in points, and still tap.
const tapSlop = 10;

/*
 * The phone's lightbox: the image fits below the native header on black, as wide or as tall as its shape lets it be.
 * The header names the image; a tap on the unzoomed image or the black around it hides the header and the status
 * bar so the image fills the screen, and the next tap brings them back. Opened among other images, it swipes left
 * and right between them a page at a time, as Photos does. Close, Back and the system's escape gesture close it.
 */
export function OpenImage({
  image,
  uri,
  open,
  onOpenChange,
  pages,
}: OpenImageProps): React.JSX.Element {
  const [barHidden, setBarHidden] = useState(false);

  // The viewer stays mounted while closed, so the bar comes back for the next image.
  const close = (): void => {
    setBarHidden(false);
    onOpenChange(false);
  };

  const toggleBar = useCallback(() => setBarHidden((was) => !was), []);
  const shown = pages ? pageImageAt(pages) : image;

  return (
    <MediaModal
      open={open}
      title={labelOf(shown)}
      barHidden={barHidden}
      onClose={close}
    >
      <StatusBar hidden={barHidden} barStyle="light-content" animated />
      {pages ? (
        <ImagePager {...pages} onPress={toggleBar} />
      ) : (
        <ZoomableImage uri={uri} label={labelOf(image)} onPress={toggleBar} />
      )}
    </MediaModal>
  );
}

const labelOf = (image: LabelledImage): string => imageLabel(image) ?? 'Image';

function pageImageAt(pages: OpenImagePages): LabelledImage {
  const page = pages.images[pages.index];

  return page ? pageImage(page) : { blob: {} };
}

interface ImagePagerProps extends OpenImagePages {
  onPress: () => void;
}

const keyOf = (page: PageImage): string => page.key;

// Only the pages beside the one shown are drawn. Keyed on the window's width, so a turned phone redraws at the page it showed.
function ImagePager({
  images,
  index,
  imageUrl,
  onSwipe,
  onPress,
}: ImagePagerProps): React.JSX.Element {
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(index);

  const renderItem: ListRenderItem<PageImage> = ({ item }) => (
    <ImagePage page={item} imageUrl={imageUrl} onPress={onPress} />
  );

  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);
    const shown = images[page];

    if (!shown) return;
    setAt(page);
    onSwipe(shown);
  };

  return (
    <FlatList
      key={width}
      data={images}
      keyExtractor={keyOf}
      renderItem={renderItem}
      horizontal
      pagingEnabled
      initialScrollIndex={at}
      getItemLayout={(_, page) => ({
        length: width,
        offset: width * page,
        index: page,
      })}
      initialNumToRender={1}
      maxToRenderPerBatch={2}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      onMomentumScrollEnd={settle}
    />
  );
}

interface ImagePageProps {
  page: PageImage;
  imageUrl: ImageUrl;
  onPress: () => void;
}

function ImagePage({
  page,
  imageUrl,
  onPress,
}: ImagePageProps): React.JSX.Element {
  const uri = usePageUri(imageUrl, page);

  return (
    <ZoomableImage
      uri={uri}
      label={labelOf(pageImage(page))}
      onPress={onPress}
    />
  );
}

interface ZoomableImageProps {
  uri: string;
  label: string;
  onPress: () => void;
}

// A tap toggles the header only at the image's own size, so a tap while zoomed in leaves the view as it is.
interface UnzoomedTap {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  gesture: TapGesture;
}

function useUnzoomedTap(onTap: () => void): UnzoomedTap {
  const zoom = useRef(1);

  /*
   * Gesture Handler's tap, since the zooming ScrollView takes a Pressable's touch before it can press. A finger
   * that travels is a swipe between pages, not a tap.
   */
  const gesture = useTapGesture({
    runOnJS: true,
    maxDistance: tapSlop,
    onActivate: () => {
      if (zoom.current <= 1) onTap();
    },
  });

  return {
    onScroll: (event) => {
      zoom.current = event.nativeEvent.zoomScale ?? 1;
    },
    gesture,
  };
}

function ZoomableImage(props: ZoomableImageProps): React.JSX.Element {
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(0);
  const size = { width, height };
  const tap = useUnzoomedTap(props.onPress);

  return (
    <ScrollView
      style={{ width }}
      contentInsetAdjustmentBehavior="never"
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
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
      <GestureDetector gesture={tap.gesture}>
        <View style={size}>
          <Image
            source={{ uri: props.uri }}
            resizeMode="contain"
            accessibilityLabel={props.label}
            style={size}
          />
        </View>
      </GestureDetector>
    </ScrollView>
  );
}
