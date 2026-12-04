import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { LiteDebouncer } from '@tanstack/pacer-lite';
import { useEffect, useState, type ReactElement } from 'react';
import { percentLabel } from './conversation-options';

/*
 * What a row shows while the person edits it: their own value until the Server's changes, so a save coming back, or
 * a change from another Device, replaces it.
 */
function useHeld<Value>(server: Value): [Value, (value: Value) => void] {
  const [held, setHeld] = useState({ server, value: server });

  if (held.server !== server) setHeld({ server, value: server });

  return [held.value, (value) => setHeld({ server, value })];
}

type TextRowProps = {
  title: string;
  placeholder: string;
  value: string;
  disabled: boolean;
  onCommit: (text: string) => void;
};

const textRowProps = (
  props: TextRowProps,
  [text, setText]: [string, (text: string) => void],
): React.ComponentProps<typeof FieldGroup.TextField> => ({
  title: props.title,
  placeholder: props.placeholder,
  multiline: true,
  disabled: props.disabled,
  value: text,
  onChangeText: setText,
  onBlur: () => {
    if (text.trim() !== props.value) props.onCommit(text);
  },
});

// A text the Server keeps, sent when the field is left and only when it changed.
export function HeldTextRow(props: TextRowProps): ReactElement {
  return (
    <FieldGroup.TextField {...textRowProps(props, useHeld(props.value))} />
  );
}

// How long a slider rests before its value is sent.
const settleMs = 250;

type SliderRowProps = {
  title: string;
  value: number;
  max: number;
  disabled: boolean;
  onCommit: (value: number) => void;
};

// A percentage the Server keeps: it moves under the pointer and is sent once the drag rests.
export function HeldSliderRow(props: SliderRowProps): ReactElement {
  const [value, setValue] = useHeld(props.value);

  const [settled] = useState(
    () =>
      new LiteDebouncer(
        (next: number, commit: SliderRowProps['onCommit']) => commit(next),
        { wait: settleMs },
      ),
  );

  useEffect(() => settled.flush, [settled]);

  return (
    <FieldGroup.Slider
      title={props.title}
      max={props.max}
      disabled={props.disabled}
      min={0}
      step={1}
      value={value}
      valueLabel={percentLabel(Math.round(value))}
      onValueChange={(next) => {
        setValue(next);
        settled.maybeExecute(Math.round(next), props.onCommit);
      }}
    />
  );
}
