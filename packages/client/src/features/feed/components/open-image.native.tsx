import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { useRef } from 'react';
import {
  Image,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { imageLabel } from '../view/image-label';
import type { OpenImageProps } from './open-image-props';

// iOS zooms a ScrollView's content by pinching; Android ignores the zoom props.
const maximumZoomScale = 4;

// The close button sits this far below the safe area's top edge.
const closeButtonGap = 8;

/*
 * The phone's lightbox: the image fills the whole screen on black, as wide or as tall as its shape lets it be.
 * A tap on the unzoomed image or the black around it, the close button, Back and the system's escape gesture all close it.
 */
export function OpenImage({
  image,
  uri,
  open,
  onOpenChange,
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
        <ZoomableImage
          uri={uri}
          label={imageLabel(image) ?? 'Image'}
          onPress={close}
        />
        <CloseButton onPress={close} />
      </View>
    </Modal>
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
