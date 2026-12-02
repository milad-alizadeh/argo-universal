import { PortalHost } from '@repo/kit/primitives/overlays/portal';
import { createContext, type ReactNode, useId } from 'react';
import { Platform, View } from 'react-native';

export const FrameBackgroundPlace = createContext<string | undefined>(
  undefined,
);

// A layer below the Frame's panes and glass, shared by the pages it draws.
export function FrameBackground({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const name = useId();

  if (Platform.OS !== 'web') return children;

  return (
    <FrameBackgroundPlace value={name}>
      <View className="absolute inset-0" pointerEvents="none">
        <PortalHost name={name} />
      </View>
      {children}
    </FrameBackgroundPlace>
  );
}
