import { RNHostView } from '@expo/ui';
import { Button as SwiftButton, Image, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  animation,
  Animation,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled,
  dynamicTypeSize,
  labelStyle,
  opacity,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import type { IconSize } from '@repo/contracts/kit-symbols';
import type { IconButtonSize } from '@repo/contracts/kit-tokens';
import type { ComponentProps, ReactElement } from 'react';
import { useCSSVariable, useUniwind } from 'uniwind';
import { Icon, IconSlot } from '#primitives/content/icon';
import { liquidGlassAvailable } from '#primitives/content/liquid-glass';
import { Host } from '#primitives/native/host';
import { millisecondsPerSecond } from '../../../format-elapsed';
import { motionDuration } from '../../../motion';
import { nativeIconName } from '../../../symbols/native-icon-name';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import { useFixedSizeChrome } from './fixed-size-chrome';
import type { IconButtonProps } from './icon-button';
import { sizeOf, variantOf } from './icon-button-defaults';
import { iconButtonGlyph } from './icon-button-glyph';
import { pressOf } from './icon-button-press';

type SwiftProps = ComponentProps<typeof SwiftButton>;

type Variant = NonNullable<IconButtonProps['variant']>;

const glassStyles = {
  primary: 'glassProminent',
  secondary: 'glass',
  ghost: 'borderless',
} as const satisfies Record<Variant, Parameters<typeof buttonStyle>[0]>;

// Before iOS 26 the glass styles draw nothing, so a button takes the bordered looks that have a filled or tinted circle.
const borderedStyles = {
  primary: 'borderedProminent',
  secondary: 'bordered',
  ghost: 'borderless',
} as const satisfies Record<Variant, Parameters<typeof buttonStyle>[0]>;

/*
 * SwiftUI draws mini as small and extra large as large, so each size is one of the platform's own steps: small,
 * regular and large.
 */
const controlSizes = {
  sm: 'small',
  md: 'regular',
  lg: 'large',
} as const satisfies Record<IconButtonSize, Parameters<typeof controlSize>[0]>;

// The hosted SVG glyph's size at each control size, near the SF Symbol SwiftUI draws there.
const hostedGlyphSizes = {
  sm: 'sm',
  md: 'sm',
  lg: 'md',
} as const satisfies Record<IconButtonSize, IconSize>;

const styles = liquidGlassAvailable ? glassStyles : borderedStyles;

/*
 * Expo UI's icon button: the label is the spoken name, the glyph its image, and the control size the size. A glyph
 * with no SF Symbol is the Button's own label view, and VoiceOver names the Button from the spoken name.
 */
export function IconButton(props: IconButtonProps): ReactElement {
  const fixed = useFixedSizeChrome();
  const glyph = iconButtonGlyph(props.icon, props.selected ?? false);
  const modifiers = useIconButtonModifiers(props, fixed);

  return (
    <Host seed="primary" matchContents>
      {!props.alternateIcon && glyph.kind === 'system' ? (
        <SwiftButton
          label={props.accessibilityLabel}
          systemImage={glyph.name}
          modifiers={modifiers}
          onPress={pressOf(props)}
        />
      ) : (
        <SwiftButton
          modifiers={[
            ...modifiers,
            accessibilityLabel(props.accessibilityLabel),
          ]}
          onPress={pressOf(props)}
        >
          <CustomGlyph {...props} glyph={glyph} />
        </SwiftButton>
      )}
    </Host>
  );
}

function useIconButtonModifiers(
  props: IconButtonProps,
  fixed: boolean,
): NonNullable<SwiftProps['modifiers']> {
  const { theme } = useUniwind();
  const dark = useCSSVariable('--color-neutral-900');
  const modifiers = swiftButtonModifiers(props, fixed);

  if (
    liquidGlassAvailable &&
    props.appearance === 'prominent-neutral' &&
    theme === 'dark' &&
    typeof dark === 'string'
  )
    modifiers.push(tint(dark));

  return modifiers;
}

// The glyph's colour is the one SwiftUI gives a system image: the prominent circle's foreground, else the tint.
type HostedGlyphProps = Pick<
  IconButtonProps,
  'icon' | 'variant' | 'size' | 'disabled' | 'selected'
>;

function CustomGlyph(
  props: IconButtonProps & { glyph: ReturnType<typeof iconButtonGlyph> },
): ReactElement {
  if (props.alternateIcon)
    return <CrossfadingGlyph {...props} alternateIcon={props.alternateIcon} />;

  return props.glyph.kind === 'asset' ? (
    <Image assetName={props.glyph.name} />
  ) : (
    <HostedGlyph {...props} />
  );
}

const glyphFade = Animation.easeInOut({
  duration: motionDuration.exit / millisecondsPerSecond,
});

function CrossfadingGlyph({
  alternateIcon,
  ...props
}: HostedGlyphProps &
  Required<Pick<IconButtonProps, 'alternateIcon'>>): ReactElement {
  const reducedMotion = useReducedMotionNow();
  const { visible, name } = alternateIcon;
  const motion = reducedMotion ? [] : [animation(glyphFade, visible)];

  return (
    <ZStack>
      <ZStack modifiers={[opacity(visible ? 0 : 1), ...motion]}>
        <HostedGlyph {...props} />
      </ZStack>
      <ZStack modifiers={[opacity(visible ? 1 : 0), ...motion]}>
        <HostedGlyph {...props} icon={name} />
      </ZStack>
    </ZStack>
  );
}

const hostedGlyphClass = (props: HostedGlyphProps): string => {
  if (props.disabled) return 'text-muted-foreground';

  return variantOf(props) === 'primary'
    ? 'text-primary-foreground'
    : 'text-primary';
};

/*
 * The SVG glyph hosted from React Native. It takes no touches, so the Button around it gets the tap and presses once
 * however the circle is tapped; VoiceOver hears the Button's name.
 */
function HostedGlyph(props: HostedGlyphProps): ReactElement {
  return (
    <RNHostView matchContents>
      <IconSlot
        size={hostedGlyphSizes[sizeOf(props)]}
        pointerEvents="none"
        {...inertGlyphSlot}
      >
        <Icon
          name={props.icon}
          filled={props.selected ?? false}
          className={hostedGlyphClass(props)}
        />
      </IconSlot>
    </RNHostView>
  );
}

// The slot only draws: it is no touch target and no accessibility element of its own.
const inertGlyphSlot = {
  collapsable: false,
  accessible: false,
  accessibilityElementsHidden: true,
} as const;

// The circle's look, which the menu an icon button opens draws its label with too (IconButtonMenu).
export function swiftButtonModifiers(
  props: Pick<IconButtonProps, 'variant' | 'size' | 'disabled'>,
  fixed: boolean,
): NonNullable<SwiftProps['modifiers']> {
  return [
    buttonStyle(styles[variantOf(props)]),
    controlSize(controlSizes[sizeOf(props)]),
    labelStyle('iconOnly'),
    buttonBorderShape('circle'),
    disabled(props.disabled ?? false),
    ...(fixed ? [dynamicTypeSize('large')] : []),
  ];
}

// Expo UI's shared icon name also allows an Android drawable; on iOS it is always an SF Symbol name.
export function swiftSystemImage(
  props: Pick<IconButtonProps, 'icon' | 'selected'>,
): SwiftProps['systemImage'] {
  const name = nativeIconName(props.icon, props.selected ?? false);

  return typeof name === 'string' ? name : undefined;
}
