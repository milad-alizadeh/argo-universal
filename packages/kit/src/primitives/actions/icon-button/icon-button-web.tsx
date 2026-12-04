import type { ComponentProps, ReactElement } from 'react';
import { Pressable, type ViewStyle } from 'react-native';
import { cn } from '#kit/utils';
import {
  buttonDisabledLooks,
  buttonHoveredLooks,
  buttonLooks,
  buttonPressedLooks,
} from '#primitives/actions/button';
import { Icon } from '#primitives/content/icon';
import type { IconButtonProps } from './icon-button';
import { sizeOf, variantOf } from './icon-button-defaults';
import { pressOf } from './icon-button-press';
import { webBoxOf, webGlyphOf } from './icon-button-web-size';
import { PendingBreath } from './pending-breath';

type Variant = NonNullable<IconButtonProps['variant']>;

type WebProps = IconButtonProps &
  Omit<ComponentProps<typeof Pressable>, keyof IconButtonProps>;

const owned = new Set([
  'icon',
  'size',
  'variant',
  'selected',
  'muted',
  'danger',
  'control',
  'glass',
  'alternateIcon',
  'inset',
  'insetGlyph',
  'glassTint',
  'pending',
  'accessibilityLabel',
  'disabled',
  'onPress',
  'onPressSelected',
  'testID',
  'children',
]);

// A Radix trigger clones its child with handlers, aria state and a ref; whatever the control does not own passes on.
function triggerProps(
  props: WebProps,
): Partial<Omit<WebProps, keyof IconButtonProps>> {
  return Object.fromEntries(
    Object.entries(props).filter(([key]) => !owned.has(key)),
  );
}

export function WebIconButton(props: WebProps): ReactElement {
  return (
    <Pressable
      {...triggerProps(props)}
      {...pressableProps(props)}
      aria-pressed={props.selected}
    >
      <PendingBreath active={props.pending ?? false}>
        <WebGlyph {...props} />
      </PendingBreath>
    </Pressable>
  );
}

function pressableProps(
  props: IconButtonProps,
): ComponentProps<typeof Pressable> {
  return {
    accessibilityRole: 'button',
    accessibilityLabel: props.accessibilityLabel,
    disabled: props.disabled ?? false,
    onPress: pressOf(props),
    testID: props.testID,
    className: cn(
      webClass,
      webBox(props),
      ghostClass(props),
      glassClass(props),
    ),
    style: (state) => (props.glass ? {} : webLook(props, state)),
  };
}

const webBox = (props: IconButtonProps): string =>
  props.control ? 'size-7' : webBoxOf(sizeOf(props));

function WebGlyph(props: IconButtonProps): ReactElement {
  const glyph = props.disabled ? 'text-foreground/38' : webGlyph(props);

  return (
    <Icon
      name={
        props.alternateIcon?.visible ? props.alternateIcon.name : props.icon
      }
      size={webGlyphOf(sizeOf(props))}
      filled={props.selected ?? false}
      className={glyph}
    />
  );
}

const webClass =
  'shrink-0 items-center justify-center rounded-full web:transition-all web:duration-150';

// Ghost has no fill, so it takes the hover and pressed tints, and the theme's selected tint when selected; the lit looks carry their own.
const ghostClass = (props: IconButtonProps): string =>
  variantOf(props) === 'ghost'
    ? cn(
        'web:hover:bg-hover web:active:bg-pressed',
        props.selected && 'bg-selected',
      )
    : '';

// Glass takes a see-through tint and the backdrop's blur in place of the lit looks, which bring a solid fill and an outline.
const glassClass = (props: IconButtonProps): string =>
  props.glass
    ? 'bg-foreground/10 web:backdrop-blur-glass web:hover:bg-foreground/15 web:active:bg-foreground/20'
    : '';

function webGlyph(props: IconButtonProps): string {
  if (props.danger) return 'text-danger';

  return props.muted ? 'text-muted-foreground' : webGlyphs[variantOf(props)];
}

const webGlyphs = {
  primary: 'text-primary-foreground',
  secondary: 'text-foreground',
  ghost: 'text-primary',
} as const satisfies Record<Variant, string>;

// The Button's lit looks for the same three, which it names primary, secondary and text.
const buttonVariants = {
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'text',
} as const satisfies Record<Variant, keyof typeof buttonLooks>;

interface WebState {
  pressed: boolean;
  hovered?: boolean;
}

// Hovered and pressed spread after the lit look; a disabled button takes neither.
function webLook(props: IconButtonProps, state: WebState): ViewStyle {
  const name = buttonVariants[variantOf(props)];
  const disabled = props.disabled ?? false;

  return {
    ...buttonLooks[name],
    ...stateLook(name, disabled, state),
    ...buttonDisabledLooks[`${disabled}`][name],
  };
}

function stateLook(
  name: keyof typeof buttonLooks,
  disabled: boolean,
  state: WebState,
): ViewStyle {
  return disabled ? {} : enabledLook(name, state);
}

function enabledLook(
  name: keyof typeof buttonLooks,
  state: WebState,
): ViewStyle {
  return { ...hoveredLook(name, state), ...pressedLook(name, state) };
}

function hoveredLook(
  name: keyof typeof buttonLooks,
  state: WebState,
): ViewStyle {
  return state.hovered || state.pressed ? buttonHoveredLooks[name] : {};
}

function pressedLook(
  name: keyof typeof buttonLooks,
  state: WebState,
): ViewStyle {
  return state.pressed ? buttonPressedLooks[name] : {};
}
