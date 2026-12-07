import { requireNativeView } from 'expo';
import type { ReactElement } from 'react';
import type { ViewProps } from 'react-native';
import { useIconBox } from '../../../symbols/icon-size';
import type { SpinProps } from './spin-props';

interface NativeSpinProps extends ViewProps {
  spinning: boolean;
}

const NativeSpin = requireNativeView<NativeSpinProps>('ArgoSpin');

/*
 * The native view (apps/universal-app/modules/argo-spin) turns its content once every three seconds, with Core
 * Animation on iOS and a view animator on Android, and only while it is in a window, so a turning mark costs no
 * JavaScript or worklet per frame. The web's `animate-turn` keeps the same period.
 */
export function Spin({ spinning, children, size }: SpinProps): ReactElement {
  const box = useIconBox(size);

  return (
    <NativeSpin spinning={spinning} style={box}>
      {children}
    </NativeSpin>
  );
}
