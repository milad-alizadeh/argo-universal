import { faderDefaults } from '@repo/contracts/kit-tokens';
import { useState } from 'react';
import type { ViewProps } from 'react-native';
import { isRightToLeft } from './fader-direction';
import type { DragSource } from './fader-drag-tracker';
import type { FaderProps } from './fader-props';
import { useFaderValue, type FaderValue } from './fader-value';

export interface FaderState {
  orientation: NonNullable<FaderProps['orientation']>;
  control: FaderValue;
  source: DragSource & {
    onDrag: (value: number) => void;
    onPreview: (value: number) => void;
    onDragEnd: (value?: number) => void;
  };
  onLayout: ViewProps['onLayout'];
}

const unmeasured = { width: 0, height: 0 };

// Everything a Fader holds besides its drawing: its direction, its value and what it listens to.
export function useFader(props: FaderProps): FaderState {
  const orientation = props.orientation ?? faderDefaults.orientation;
  const control = useFaderValue(props);
  const [size, setSize] = useState(unmeasured);
  const [preview, setPreview] = useState<number>();

  const shown =
    preview === undefined
      ? control
      : { ...control, value: preview, hasPendingValue: true };

  const source: FaderState['source'] = {
    orientation,
    disabled: props.disabled ?? false,
    range: props,
    value: control.value,
    size,
    isRightToLeft,
    onDrag: control.set,
    onPreview: setPreview,
    onDragEnd: (value) => {
      setPreview(undefined);

      if (value !== undefined) control.set(value);
    },
  };

  const onLayout: ViewProps['onLayout'] = (event) =>
    setSize(event.nativeEvent.layout);

  return { orientation, control: shown, source, onLayout };
}
