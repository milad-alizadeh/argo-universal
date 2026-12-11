import { Icon } from '@expo/ui';
import {
  AnimatedVisibility,
  Box,
  EnterTransition,
  ExitTransition,
  FilledIconButton,
  IconButton as ComposeIconButton,
  FilledTonalIconButton,
} from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import type { ComponentProps, ReactElement } from 'react';
import { useNativeTheme } from '#kit/native-theme';
import { Host } from '#primitives/native/host';
import { useIconPixels } from '../../../symbols/icon-size';
import { resolveIcon } from '../../../symbols/icon-symbol';
import { NativeIcon } from '../../../symbols/native-icon';
import { svgDrawing } from '../../../symbols/svg-drawings.android';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import type { IconButtonProps } from './icon-button';
import { androidGlyphOf, androidModifiersOf } from './icon-button-android-size';
import { sizeOf, variantOf } from './icon-button-defaults';
import { InsetIconButton } from './icon-button-inset';
import { pressOf } from './icon-button-press';
import { PendingBreath } from './pending-breath';

type Variant = NonNullable<IconButtonProps['variant']>;

type ComposeProps = Omit<ComponentProps<typeof ComposeIconButton>, 'children'>;

const controls = {
  primary: FilledIconButton,
  secondary: FilledTonalIconButton,
  ghost: ComposeIconButton,
} as const satisfies Record<Variant, typeof ComposeIconButton>;

// Compose's own icon buttons: a circle of exactly the size modifier, which a Compose Button's padding and minimum width cannot give.
export function IconButton(props: IconButtonProps): ReactElement {
  if (props.insetCircle || (props.inset && props.insetGlyph))
    return <InsetIconButton {...props} />;

  return (
    <PendingBreath active={props.pending ?? false}>
      <Host seed="primary" matchContents>
        <ComposeControl {...props} />
      </Host>
    </PendingBreath>
  );
}

// The button alone, for a row already inside a Compose host (IconButtonControl).
export function ComposeControl(props: IconButtonProps): ReactElement {
  const Control = controls[variantOf(props)];

  return (
    <Control {...useComposeProps(props)}>
      {props.alternateIcon ? (
        <CrossfadingGlyph {...props} alternateIcon={props.alternateIcon} />
      ) : (
        <ControlIcon {...props} />
      )}
    </Control>
  );
}

const glyphEnter = EnterTransition.fadeIn();

const glyphExit = ExitTransition.fadeOut();

function CrossfadingGlyph({
  alternateIcon,
  ...props
}: IconButtonProps &
  Required<Pick<IconButtonProps, 'alternateIcon'>>): ReactElement {
  const reducedMotion = useReducedMotionNow();
  const { visible, name } = alternateIcon;

  if (reducedMotion)
    return <ControlIcon {...props} icon={visible ? name : props.icon} />;

  return (
    <Box contentAlignment="center">
      <AnimatedVisibility
        visible={!visible}
        enterTransition={glyphEnter}
        exitTransition={glyphExit}
      >
        <ControlIcon {...props} />
      </AnimatedVisibility>
      <AnimatedVisibility
        visible={visible}
        enterTransition={glyphEnter}
        exitTransition={glyphExit}
      >
        <ControlIcon {...props} icon={name} />
      </AnimatedVisibility>
    </Box>
  );
}

function ControlIcon(props: IconButtonProps): ReactElement {
  const { symbol } = resolveIcon(props.icon);
  const size = androidGlyphOf(sizeOf(props));
  const pixels = useIconPixels(size);

  if ('svg' in symbol)
    return <Icon name={svgDrawing(symbol.svg)} size={pixels} />;

  return (
    <NativeIcon
      name={props.icon}
      size={size}
      filled={props.selected ?? false}
      color={undefined}
    />
  );
}

const contentRoles = {
  primary: 'primaryForeground',
  secondary: 'foreground',
  ghost: 'primary',
} as const satisfies Record<Variant, string>;

const containerRoles = {
  primary: 'primary',
  secondary: undefined,
  ghost: undefined,
} as const satisfies Record<Variant, string | undefined>;

function useColors(variant: Variant): NonNullable<ComposeProps['colors']> {
  const { colors } = useNativeTheme();
  const container = containerRoles[variant];

  return {
    contentColor: colors[contentRoles[variant]],
    containerColor: container && colors[container],
  };
}

function useComposeProps(props: IconButtonProps): ComposeProps {
  const colors = useColors(variantOf(props));

  return {
    onClick: pressOf(props),
    enabled: !props.disabled,
    colors,
    modifiers: [
      ...androidModifiersOf(sizeOf(props)),
      semantics({ contentDescription: props.accessibilityLabel }),
    ],
  };
}
