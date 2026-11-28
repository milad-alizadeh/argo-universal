import { faderDefaults } from '@repo/contracts/kit-tokens';
import { useState } from 'react';
import type { ViewProps } from 'react-native';
import type { DragSource } from './fader-drag-tracker';
import type { FaderProps } from './fader-props';
import { useFaderValue, type FaderValue } from './fader-value';

export interface FaderState {
  orientation: NonNullable<FaderProps['orientation']>;
  control: FaderValue;
  source: DragSource;
  onLayout: ViewProps['onLayout'];
}

const unmeasured = { width: 0, height: 0 };

const sourceOf = (
  props: FaderProps,
  state: Pick<FaderState, 'orientation' | 'control'>,
  size: DragSource['size'],
  preview: Pick<DragSource, 'onPreview' | 'onDragEnd'>,
): DragSource => ({
  orientation: state.orientation,
  disabled: props.disabled ?? false,
  range: props,
  value: state.control.value,
  size,
  onDrag: state.control.set,
  ...preview,
});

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
  const source = sourceOf(props, { orientation, control }, size, {
    onPreview: setPreview,
    onDragEnd: (value) => {
      setPreview(undefined);
      if (value !== undefined) control.set(value);
    },
  });

  const onLayout: ViewProps['onLayout'] = (event) =>
    setSize(event.nativeEvent.layout);

  return { orientation, control: shown, source, onLayout };
}
