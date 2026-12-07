import type { ReactElement } from 'react';
import { View } from 'react-native';
import { useIconBox } from '../../../symbols/icon-size';
import type { SpinProps } from './spin-props';

// The browser turns it with a CSS animation, on the compositor; `animate-turn` is the native view's three-second turn.
export function Spin({ spinning, children, size }: SpinProps): ReactElement {
  const box = useIconBox(size);

  return (
    <View style={box} className={spinning ? 'animate-turn' : undefined}>
      {children}
    </View>
  );
}
