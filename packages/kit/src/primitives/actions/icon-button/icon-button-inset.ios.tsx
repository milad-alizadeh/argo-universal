import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import { useUniwind } from 'uniwind';
import {
  insetControlHeight,
  insetControlNeutral,
  insetControlTarget,
  insetControlWidth,
} from '#kit/inset-control';
import { cn } from '#kit/utils';
import { Icon } from '#primitives/content/icon';
import { LiquidGlass } from '#primitives/content/liquid-glass';
import type { IconButtonProps } from './icon-button';
import { variantOf } from './icon-button-defaults';
import { pressOf } from './icon-button-press';

const circle = cn(
  insetControlHeight,
  insetControlWidth,
  'items-center justify-center rounded-full',
);

// iOS stock glass ties the painted circle to its Button size. The inset drawing gives each circle an independent Pressable.
export function InsetIconButton(props: IconButtonProps): ReactElement {
  const { theme } = useUniwind();
  const darkGlass = props.glassTint === 'dark' && theme === 'dark';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{
        ...props.accessibilityState,
        selected: props.selected,
      }}
      aria-busy={props['aria-busy']}
      aria-pressed={props['aria-pressed']}
      disabled={props.disabled ?? false}
      onPress={pressOf(props)}
      testID={props.testID}
      className={cn(
        insetControlTarget,
        'shrink-0 items-center justify-center',
        props.disabled && 'opacity-35',
      )}
    >
      {({ pressed }) => (
        <InsetSurface {...props} darkGlass={darkGlass} pressed={pressed} />
      )}
    </Pressable>
  );
}

type SurfaceProps = IconButtonProps & { darkGlass: boolean; pressed: boolean };

function InsetSurface(props: SurfaceProps): ReactElement {
  const primary = variantOf(props) === 'primary';
  const glyph = (
    <Icon
      name={props.icon}
      size="sm"
      filled={props.selected ?? false}
      className={glyphInk(props, primary)}
    />
  );
  const pressLook = props.pressed && 'opacity-75';

  return props.darkGlass ? (
    <LiquidGlass
      corners="pill"
      darkTint
      className={cn(circle, 'border border-neutral-400', pressLook)}
      fallbackClassName="bg-neutral-950"
    >
      {glyph}
    </LiquidGlass>
  ) : (
    <View
      className={cn(
        circle,
        primary
          ? 'bg-neutral-800 dark:bg-neutral-200'
          : cn('border', insetControlNeutral),
        pressLook,
      )}
    >
      {glyph}
    </View>
  );
}

function glyphInk(props: SurfaceProps, primary: boolean): string {
  if (props.danger) return 'text-danger';

  return props.darkGlass
    ? 'text-white'
    : primary
      ? 'text-white dark:text-neutral-950'
      : 'text-foreground';
}
