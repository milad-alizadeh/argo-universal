import { iconSymbols } from '@repo/contracts/kit-symbols';
import { usePrimitiveColor } from '@repo/kit/primitives/native/primitive-color';
import type { JSX, ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { ScreenStack, ScreenStackItem } from 'react-native-screens';

export interface MediaFrameProps {
  children: ReactNode;
  onClose: () => void;
}

// The navigation bar owns Close and reserves space above the media.
export function MediaFrame({
  children,
  onClose,
}: MediaFrameProps): JSX.Element {
  const backgroundColor = usePrimitiveColor('text-scrim');
  const color = usePrimitiveColor('text-ink-on-dark');

  return (
    <ScreenStack style={StyleSheet.absoluteFill}>
      <ScreenStackItem
        screenId="media"
        activityState={2}
        style={StyleSheet.absoluteFill}
        headerConfig={{
          title: '',
          hideBackButton: true,
          hideShadow: true,
          translucent: false,
          backgroundColor,
          color,
          experimental_userInterfaceStyle: 'dark',
          headerRightBarButtonItems: [
            {
              type: 'button',
              icon: { type: 'sfSymbol', name: iconSymbols.close.sf },
              accessibilityLabel: 'Close',
              onPress: onClose,
            },
          ],
        }}
      >
        {children}
      </ScreenStackItem>
    </ScreenStack>
  );
}
