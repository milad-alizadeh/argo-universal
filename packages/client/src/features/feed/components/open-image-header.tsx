import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const fadeMs = 150;

// The bar's buttons sit this far below the safe area's top edge, as the full-screen close button does.
const barTopGap = 8;

export interface OpenImageHeaderProps {
  title: string;
  shown: boolean;
  onDone: () => void;
}

/*
 * The open image's bar, as a phone's image viewer draws one: Done and the image's name. A tap on the image hides it
 * and the next one brings it back, so the image can fill the screen.
 */
export function OpenImageHeader(
  props: OpenImageHeaderProps,
): React.JSX.Element | null {
  const insets = useSafeAreaInsets();

  if (!props.shown) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(fadeMs)}
      exiting={FadeOut.duration(fadeMs)}
      className="absolute top-0 right-0 left-0 z-10 flex-row items-center gap-3 border-b border-border bg-background/90 px-4 pb-2"
      style={{ paddingTop: insets.top + barTopGap }}
    >
      <IconButton
        icon="check"
        variant="secondary"
        size="lg"
        accessibilityLabel="Done"
        onPress={props.onDone}
      />
      <View className="min-w-0 flex-1">
        <Text role="heading" aria-level={1} numberOfLines={1}>
          {props.title}
        </Text>
      </View>
    </Animated.View>
  );
}

export interface ImageChrome {
  shown: boolean;
  toggle: () => void;
}

// Whether the open image's bar shows: it opens shown, and each tap on the image flips it.
export function useImageChrome(): ImageChrome {
  const [shown, setShown] = useState(true);
  const toggle = useCallback((): void => setShown((was) => !was), []);

  return { shown, toggle };
}
