import { cn } from '@repo/kit/utils';
import {
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
} from 'react';
import {
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { decoderPage, frameScript } from './native-decoder-page';
import {
  SimulatorPictureFillContext,
  type SimulatorPictureFill,
} from './simulator-picture-fill';
import type {
  ScreenPoint,
  SimulatorScreenProps,
} from './simulator-screen-props';
import { gestureOf } from './touch-gesture';

type Press = { from: ScreenPoint; at: number };

type Size = { width: number; height: number };

// WebCodecs needs a secure context, which a page with an `https` base address is.
const secureOrigin = 'https://argo.invalid';

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/*
 * A box of the device's ratio: the largest that fits the room, or as wide as the room however tall that makes it; the
 * room itself until a frame names the ratio.
 */
function fit(
  room: Size | undefined,
  device: Size | undefined,
  fill: SimulatorPictureFill,
): Size {
  if (!room) return { width: 1, height: 1 };

  if (!device) return room;

  const across = room.width / device.width;

  const scale =
    fill === 'width' ? across : Math.min(across, room.height / device.height);

  return { width: device.width * scale, height: device.height * scale };
}

interface DecodedFrames {
  web: React.RefObject<ComponentRef<typeof WebView> | null>;
  device: Size | undefined;
  loaded: () => void;
  lost: () => void;
}

// Frames go into the page once it has loaded, and again after the system ends its process. The device's size is the latest frame's.
function useDecodedFrames(
  listen: SimulatorScreenProps['listen'],
): DecodedFrames {
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<Size>();

  useEffect(() => {
    if (!ready) return;

    return listen((frame) => {
      setDevice((known) =>
        known?.width === frame.width && known.height === frame.height
          ? known
          : { width: frame.width, height: frame.height },
      );

      web.current?.injectJavaScript(frameScript(frame));
    });
  }, [ready, listen]);

  return {
    web,
    device,
    loaded: () => setReady(true),
    lost: () => setReady(false),
  };
}

// A press and release over the picture, as fractions of its box.
function usePress(
  fitted: Size,
  { onTap, onSwipe }: Pick<SimulatorScreenProps, 'onTap' | 'onSwipe'>,
): Pick<
  React.ComponentProps<typeof View>,
  'onStartShouldSetResponder' | 'onResponderGrant' | 'onResponderRelease'
> {
  const press = useRef<Press>(null);

  const pointOf = (event: GestureResponderEvent): ScreenPoint => ({
    x: clamp(event.nativeEvent.locationX / fitted.width),
    y: clamp(event.nativeEvent.locationY / fitted.height),
  });

  return {
    onStartShouldSetResponder: () => true,
    onResponderGrant: (event) => {
      press.current = { from: pointOf(event), at: event.nativeEvent.timestamp };
    },
    onResponderRelease: (event) => {
      const start = press.current;
      press.current = null;

      if (!start) return;

      const gesture = gestureOf(
        start.from,
        pointOf(event),
        event.nativeEvent.timestamp - start.at,
      );

      if (gesture.kind === 'tap') onTap(gesture.at);
      else onSwipe(gesture.from, gesture.to, gesture.durationMs);
    },
  };
}

/*
 * The phone's live picture: a web view decodes the device's H264 into a canvas (ADR-0070 has no native decoder), laid out
 * at the device's own ratio, centred in the space it has or as wide as it from its top (`SimulatorPictureFillContext`). A press and release over it become a tap or one swipe.
 */
export function SimulatorScreen({
  listen,
  onTap,
  onSwipe,
}: SimulatorScreenProps): ReactElement {
  const [room, setRoom] = useState<Size>();
  const { web, device, loaded, lost } = useDecodedFrames(listen);
  const fill = use(SimulatorPictureFillContext);
  const fitted = fit(room, device, fill);
  const press = usePress(fitted, { onTap, onSwipe });

  const source = useMemo(
    () => ({ html: decoderPage(), baseUrl: secureOrigin }),
    [],
  );

  return (
    <View
      className={cn(
        'flex-1 items-center overflow-hidden bg-scrim',
        fill === 'width' ? 'justify-start' : 'justify-center',
      )}
      onLayout={(event: LayoutChangeEvent) => setRoom(event.nativeEvent.layout)}
    >
      <View accessibilityLabel="Simulator screen" style={fitted} {...press}>
        <WebView
          ref={web}
          source={source}
          originWhitelist={['*']}
          pointerEvents="none"
          scrollEnabled={false}
          bounces={false}
          style={{ backgroundColor: 'black' }}
          onLoadEnd={loaded}
          onContentProcessDidTerminate={lost}
          onRenderProcessGone={lost}
        />
      </View>
    </View>
  );
}
