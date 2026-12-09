import type { ReactElement } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { cn } from '#kit/utils';
import {
  alertActionPress,
  isAlertActionEnabled,
  isCancel,
  isDestructive,
  type AlertAction,
  type AnsweredAlertProps,
} from './alert-props';

type AlertButtonsProps = Pick<AnsweredAlertProps, 'actions' | 'onOpenChange'>;

// The web reads left to right, so Cancel comes first and the answer sits at the trailing edge.
export function AlertButtons(props: AlertButtonsProps): ReactElement {
  return (
    <View className="flex-row items-center justify-end gap-2">
      {cancelFirst(props.actions).map((action) => (
        <AlertButton key={action.label} action={action} {...props} />
      ))}
    </View>
  );
}

function cancelFirst(actions: readonly AlertAction[]): AlertAction[] {
  return [...actions].sort((a, b) => Number(isCancel(b)) - Number(isCancel(a)));
}

type AlertButtonProps = AlertButtonsProps & { action: AlertAction };

/*
 * An alert's answers are one push button each. The shared Button's danger variant stays the red word a row uses
 * as its own press, which beside a filled Cancel reads as a label with no button.
 */
function AlertButton(props: AlertButtonProps): ReactElement {
  const enabled = isAlertActionEnabled(props.action, props.actions);
  const kind = buttonKind(props.action);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.action.label}
      disabled={!enabled}
      onPress={alertActionPress(props.action, props.onOpenChange)}
      className="h-8 min-w-20 shrink-0 items-center justify-center rounded-lg px-3 web:transition-colors web:duration-150"
      style={(state) => buttonStyle(kind, enabled, state)}
    >
      <Text
        className={cn('type-control', !enabled && 'opacity-40')}
        style={{ color: labelColor(kind, enabled) }}
      >
        {props.action.label}
      </Text>
    </Pressable>
  );
}

type ButtonKind = 'cancel' | 'commit' | 'danger';

function buttonKind(action: AlertAction): ButtonKind {
  if (isDestructive(action)) return 'danger';

  return isCancel(action) ? 'cancel' : 'commit';
}

interface ButtonState {
  pressed: boolean;
  hovered?: boolean;
}

// Cancel keeps a border so the quiet fill still reads as a button on the card. The answer is a solid fill.
function buttonStyle(
  kind: ButtonKind,
  enabled: boolean,
  state: ButtonState,
): ViewStyle {
  return {
    backgroundColor: fill(kind, enabled, state),
    borderColor: kind === 'cancel' && enabled ? cancelBorder : 'transparent',
    borderWidth: 1,
  };
}

const cancelBorder = 'var(--color-border)';

const fills = {
  cancel: {
    rest: 'var(--color-muted)',
    hover: 'var(--color-muted-hover)',
    pressed: 'var(--color-muted-pressed)',
  },
  commit: {
    rest: 'var(--color-primary)',
    hover: 'var(--color-primary-hover)',
    pressed: 'var(--color-primary-pressed)',
  },
  danger: {
    rest: 'var(--color-danger-button)',
    hover: 'var(--color-danger-button-hover)',
    pressed: 'var(--color-danger-button-pressed)',
  },
} as const;

const disabledFill = 'var(--color-muted)';

function fill(kind: ButtonKind, enabled: boolean, state: ButtonState): string {
  if (!enabled) return disabledFill;

  const look = fills[kind];

  if (state.pressed) return look.pressed;

  return state.hovered ? look.hover : look.rest;
}

const labelColors = {
  cancel: 'var(--color-foreground)',
  commit: 'var(--color-primary-foreground)',
  danger: 'var(--color-danger-button-foreground)',
} as const;

const disabledLabel = 'var(--color-foreground)';

function labelColor(kind: ButtonKind, enabled: boolean): string {
  return enabled ? labelColors[kind] : disabledLabel;
}
