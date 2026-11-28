import { createContext, type ReactElement } from 'react';
import {
  GestureDetector,
  useNativeGesture,
  type NativeGesture,
} from 'react-native-gesture-handler';

type ScrollGestureInfo = { gesture: NativeGesture; horizontal: boolean };

export const ScrollGestureContext = createContext<
  ScrollGestureInfo | undefined
>(undefined);

export function ScrollGesture({
  children,
  horizontal = false,
}: {
  children: ReactElement;
  horizontal?: boolean;
}): ReactElement {
  const gesture = useNativeGesture({});

  return (
    <ScrollGestureContext value={{ gesture, horizontal }}>
      <GestureDetector gesture={gesture}>{children}</GestureDetector>
    </ScrollGestureContext>
  );
}
