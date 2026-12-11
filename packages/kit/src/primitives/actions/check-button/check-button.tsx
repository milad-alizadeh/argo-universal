import type * as React from 'react';
import { Platform, type PressableProps } from 'react-native';
import { Pressable, contentActionClass } from '#primitives/actions/pressable';
import { Icon } from '#primitives/content/icon';
import { Text } from '#primitives/content/text';

interface CheckButtonProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  // Desktop: the label is drawn beside the mark, and both are one press target.
  labelled?: boolean;
}

// A circular check: the bare mark on a phone, with a full touch target around it, and the mark with its label wider.
export function CheckButton(props: CheckButtonProps): React.JSX.Element {
  return (
    <Pressable
      {...spaceKey(props)}
      role="checkbox"
      accessibilityLabel={props.label}
      aria-checked={props.value}
      onPress={() => props.onValueChange(!props.value)}
      {...look(props)}
    />
  );
}

// The bare mark reaches past its visible circle; the labelled look is already a full-size target.
const markSlop = 11;

function look(
  props: CheckButtonProps,
): Pick<PressableProps, 'hitSlop' | 'children'> & { className: string } {
  if (props.labelled)
    return { className: labelledClass, children: <LabelledCheck {...props} /> };

  return {
    hitSlop: markSlop,
    className: markClass,
    children: <Mark value={props.value} />,
  };
}

// React Native Web's checkbox role needs Space explicitly; its press responder already handles Enter.
function spaceKey(props: CheckButtonProps): Pick<PressableProps, 'onKeyDown'> {
  if (Platform.OS !== 'web') return {};

  return {
    onKeyDown: (event) => {
      if (event.nativeEvent.key !== ' ') return;
      event.preventDefault();
      props.onValueChange(!props.value);
    },
  };
}

// An empty circle until checked, then a checked one, so the two states read apart at a glance.
function Mark(props: Pick<CheckButtonProps, 'value'>): React.JSX.Element {
  return <Icon name={props.value ? 'passed' : 'pending'} />;
}

function LabelledCheck(
  props: Pick<CheckButtonProps, 'label' | 'value'>,
): React.JSX.Element {
  return (
    <>
      <Mark value={props.value} />
      <Text role="control" tone={props.value ? undefined : 'muted'}>
        {props.label}
      </Text>
    </>
  );
}

const labelledClass = contentActionClass({
  variant: 'ghost',
  className: 'h-7 gap-1.5 px-2 web:sm:px-0',
});

// A 22-point box around the icon, which the slop widens to a 44-point touch target.
const markClass = 'size-5.5 shrink-0 items-center justify-center';
