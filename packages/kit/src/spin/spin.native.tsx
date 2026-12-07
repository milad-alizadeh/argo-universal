import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import type { ViewProps } from 'react-native';
import { type SpinProps, spinPeriodMilliseconds } from './spin-props';

interface NativeSpinProps extends ViewProps {
  spinning: boolean;
  period: number;
}

const NativeSpin = requireNativeView<NativeSpinProps>('ArgoSpin');

/*
 * The native view (apps/universal-app/modules/argo-spin) turns its content with Core Animation on iOS and a view
 * animator on Android, and only while it is in a window, so a turning mark costs no JavaScript or worklet per frame.
 */
export function Spin({ spinning, children, style }: SpinProps): ReactElement {
  return (
    <NativeSpin
      spinning={spinning}
      period={spinPeriodMilliseconds}
      style={style}
    >
      {children}
    </NativeSpin>
  );
}
