import type { ReactElement } from 'react';
import { View } from 'react-native';
import type { SpinProps } from './spin-props';

// The browser turns it with a CSS animation, on the compositor; the theme's `animate-turn` keeps the period in `spinPeriodMilliseconds`.
export function Spin({ spinning, children, style }: SpinProps): ReactElement {
  return (
    <View style={style} className={spinning ? 'animate-turn' : undefined}>
      {children}
    </View>
  );
}
