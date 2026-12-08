import type * as React from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, withTiming } from 'react-native-reanimated';
import { Icon, useIconSize } from '#primitives/content/icon';
import { useAnimatedStyle, useDerivedValue } from '../../../animated-hooks';
import { motionDuration, quarterTurnDegrees } from '../../../motion';
import {
  iosChevronScale,
  nativeChevronBoxShare,
} from '../../../symbols/chevron-scale';
import { type IconSizeValue, useIconPixels } from '../../../symbols/icon-size';
import { cn } from '../../../utils';
import type { ChevronProps } from './chevron-props';

const iconNames = {
  up: 'chevron-up',
  down: 'chevron-down',
  right: 'chevron-right',
} as const;

// Every chevron in Argo is drawn here, so its size, its box and its per-platform scale have one owner.
export function Chevron(props: ChevronProps): React.JSX.Element {
  const chevron = <ChevronGlyph {...props} />;

  if (props.open === undefined) return chevron;

  return <Turning open={props.open}>{chevron}</Turning>;
}

/*
 * A chevron takes the size of the icon beside it. The web, Electron's desktop among it, draws it in that icon's box;
 * the glyph drawing shrinks the Mac's SF chevrons there (desktopChevronScale).
 */
function ChevronGlyph(props: ChevronProps): React.JSX.Element {
  // The web draws in the icon's box; a full-size chevron, such as a phone title menu's, is the whole icon too.
  if (Platform.OS === 'web' || props.fullSize)
    return <ChevronIcon {...props} />;

  return <NativeChevron {...props} />;
}

/*
 * iOS and Android draw the chevron at the icon's size but in a narrower square (nativeChevronBoxShare), so the row's gap
 * spaces it as it spaces the other glyphs. iOS shrinks SF's chevron to Material's (iosChevronScale).
 */
function NativeChevron(props: ChevronProps): React.JSX.Element {
  const glyph = <ChevronIcon {...props} />;

  return (
    <View
      style={useChevronBox(useIconSize(props.beside))}
      className="items-center justify-center"
    >
      {Platform.OS === 'ios' ? (
        <View style={{ transform: [{ scale: iosChevronScale }] }}>{glyph}</View>
      ) : (
        glyph
      )}
    </View>
  );
}

function useChevronBox(
  size: IconSizeValue,
): Pick<ViewStyle, 'width' | 'height'> {
  const side = useIconPixels(size) * nativeChevronBoxShare;

  return { width: side, height: side };
}

function ChevronIcon(props: ChevronProps): React.JSX.Element {
  return (
    <Icon
      size={props.beside}
      name={iconNames[props.direction]}
      className={cn('text-muted-foreground', props.className)}
    />
  );
}

function Turning({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <Animated.View style={useTurn(open)} className="shrink-0">
      {children}
    </Animated.View>
  );
}

type TurnStyle = ReturnType<typeof useAnimatedStyle<ViewStyle>>;

function useTurn(open: boolean): TurnStyle {
  const rotation = useDerivedValue(
    () =>
      withTiming(open ? quarterTurnDegrees : 0, {
        duration: motionDuration.enter,
        reduceMotion: ReduceMotion.System,
      }),
    [open],
  );

  return useAnimatedStyle<ViewStyle>(
    () => ({ transform: [{ rotate: `${rotation.get()}deg` }] }),
    [rotation],
  );
}
