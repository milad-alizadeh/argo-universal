import { type ReactElement, useLayoutEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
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
import { bezierEasing } from '../../../bezier-easing';
import { easingCurve, motionDuration } from '../../../motion';
import { useReducedMotionNow } from '../../../use-reduced-motion-now';
import type { IconButtonProps } from './icon-button';
import { variantOf } from './icon-button-defaults';
import { pressOf } from './icon-button-press';

const circle = cn(
  insetControlHeight,
  insetControlWidth,
  'items-center justify-center rounded-full',
);

// The inset drawing gives the circle its own touch target and can host a custom glyph.
export function InsetIconButton(props: IconButtonProps): ReactElement {
  const { theme } = useUniwind();
  const darkGlass = props.glassTint === 'dark' && theme === 'dark';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityHint}
      accessibilityValue={props.accessibilityValue}
      accessibilityState={{
        ...props.accessibilityState,
        selected: props.selected ?? props.accessibilityState?.selected,
      }}
      aria-busy={props['aria-busy']}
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
  const ink = glyphInk(props, primary);

  const glyph =
    props.insetGlyph ??
    (props.alternateIcon ? (
      <InsetGlyphCrossfade
        {...props}
        alternateIcon={props.alternateIcon}
        ink={ink}
      />
    ) : (
      <InsetGlyph {...props} ink={ink} />
    ));

  const pressLook = props.pressed && 'opacity-75';

  return props.darkGlass ? (
    <LiquidGlass
      corners="pill"
      darkTint
      className={cn(circle, 'border border-inset-control-border', pressLook)}
      fallbackClassName="bg-content"
    >
      {glyph}
    </LiquidGlass>
  ) : (
    <View
      className={cn(
        circle,
        primary ? 'bg-inset-control-primary' : insetControlNeutral,
        pressLook,
      )}
    >
      {glyph}
    </View>
  );
}

type GlyphProps = Pick<IconButtonProps, 'icon' | 'selected'> & { ink: string };

function InsetGlyph({ icon, selected, ink }: GlyphProps): ReactElement {
  return (
    <Icon name={icon} size="sm" filled={selected ?? false} className={ink} />
  );
}

const fade = {
  duration: motionDuration.exit,
  easing: bezierEasing(easingCurve.standard),
  reduceMotion: ReduceMotion.Never,
};

function InsetGlyphCrossfade({
  alternateIcon,
  ...props
}: GlyphProps &
  Required<Pick<IconButtonProps, 'alternateIcon'>>): ReactElement {
  const target = Number(alternateIcon.visible);
  const reducedMotion = useReducedMotionNow();
  const progress = useSharedValue(target);

  useLayoutEffect(() => {
    progress.set(reducedMotion ? target : withTiming(target, fade));
  }, [progress, reducedMotion, target]);

  const primaryOpacity = useAnimatedStyle(() => ({
    opacity: 1 - progress.get(),
  }));

  const alternateOpacity = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  if (reducedMotion)
    return (
      <InsetGlyph
        {...props}
        icon={alternateIcon.visible ? alternateIcon.name : props.icon}
      />
    );

  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden>
      <Animated.View style={primaryOpacity}>
        <InsetGlyph {...props} />
      </Animated.View>
      <Animated.View
        className="absolute inset-0 items-center justify-center"
        style={alternateOpacity}
      >
        <InsetGlyph {...props} icon={alternateIcon.name} />
      </Animated.View>
    </View>
  );
}

function glyphInk(props: SurfaceProps, primary: boolean): string {
  if (props.danger) return 'text-danger';

  if (props.darkGlass) return 'text-inset-control-glass-foreground';

  return primary ? 'text-inset-control-primary-foreground' : 'text-foreground';
}
