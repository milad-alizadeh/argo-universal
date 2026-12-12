import type * as React from 'react';
import { Platform, type PressableProps, View } from 'react-native';
import { Pressable, contentActionClass } from '#primitives/actions/pressable';
import { Icon, SecondaryGlyphs } from '#primitives/content/icon';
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

function look(
  props: CheckButtonProps,
): Pick<PressableProps, 'children'> & { className: string } {
  if (props.labelled)
    return { className: labelledClass, children: <LabelledCheck {...props} /> };

  return {
    className: markClass,
    children: props.value ? (
      <View className="size-5.5 items-center justify-center rounded-full bg-info">
        <SecondaryGlyphs>
          <Icon name="check" size="sm" className="text-content" />
        </SecondaryGlyphs>
      </View>
    ) : (
      <View className="size-5.5 rounded-full border border-muted-foreground" />
    ),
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

// The visible circle occupies half the touch target.
const markClass = 'size-11 shrink-0 items-center justify-center';
