import type { LegendListState } from '@legendapp/list/react-native';
import type * as React from 'react';
import { type RefObject, useEffect, useEffectEvent, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { Icon } from '#primitives/content/icon';
import { LiquidGlass } from '#primitives/content/liquid-glass';

// Only what listening for the end reads, so a caller can hand over a list that offers no more.
type ListRef = RefObject<{
  getState: () => Pick<LegendListState, 'listen'>;
} | null>;

// Which of Legend List's own states says the reader is at the end.
type AtEndState = 'isWithinMaintainScrollAtEndThreshold' | 'isNearEnd';

interface LeftEndOptions {
  /*
   * `isWithinMaintainScrollAtEndThreshold` (the default) is true while the list follows its end. `isNearEnd` is
   * true only while the end is within `onEndReachedThreshold` of the view, whatever the list is following.
   */
  atEnd?: AtEndState;
  // The list opens away from its end, where neither state changes until the reader reaches the end.
  opensAway?: boolean;
}

const listenAtEnd = (
  list: ListRef,
  atEnd: AtEndState,
  onAtEndChange: (atEnd: boolean) => void,
): (() => void) | undefined =>
  list.current?.getState().listen(atEnd, onAtEndChange);

// The newest row's key when the reader left the end of a list that follows its end, as the Feed and a Shell's output do; null while they are at the end.
export function useNewestKeyWhenLeftEnd(
  list: ListRef,
  newestKey: string,
  {
    atEnd = 'isWithinMaintainScrollAtEndThreshold',
    opensAway = false,
  }: LeftEndOptions = {},
): string | null {
  const [leftEndAt, setLeftEndAt] = useState<string | null>(
    opensAway ? newestKey : null,
  );

  const onAtEndChange = useEffectEvent((endShown: boolean) =>
    setLeftEndAt(endShown ? null : newestKey),
  );

  useEffect(() => listenAtEnd(list, atEnd, onAtEndChange), [list, atEnd]);

  return leftEndAt;
}

const jumpToLatestSizeClassName = 'size-8';

export function useJumpToLatestHeight(): number {
  const { height } = useResolveClassNames(jumpToLatestSizeClassName);

  return typeof height === 'number' ? height : 0;
}

const jumpToLatestClassName = `${jumpToLatestSizeClassName} items-center justify-center rounded-full active:opacity-70`;

// The shared floating material, edge included, as the Composer's status Pills draw it: system glass where supported, the shared readable fallback elsewhere and under Reduce Transparency. It inherits a parent that already owns the material instead of nesting another effect.
const jumpToLatestSurface = {
  corners: 'pill',
  interactive: true,
  inherit: true,
  className: jumpToLatestSizeClassName,
} as const;

const newRowsDot = (
  <View className="absolute -top-px -right-px size-2.25 rounded-full border-2 border-card bg-info" />
);

export interface JumpToLatestButtonProps {
  hasNewRows: boolean;
  onPress: () => void;
}

const jumpToLatestLabel = (hasNewRows: boolean): string =>
  hasNewRows ? 'Jump to latest, new rows' : 'Jump to latest';

// Takes the reader back to the end of a list they scrolled up in; the dot marks rows that arrived since.
export function JumpToLatestButton(
  props: JumpToLatestButtonProps,
): React.JSX.Element {
  return (
    <LiquidGlass {...jumpToLatestSurface}>
      <Pressable {...jumpButtonProps(props)} className={jumpToLatestClassName}>
        <Icon name="arrow-down" tone="neutral" />
        {props.hasNewRows && newRowsDot}
      </Pressable>
    </LiquidGlass>
  );
}

function jumpButtonProps(
  props: JumpToLatestButtonProps,
): React.ComponentProps<typeof Pressable> {
  return {
    role: 'button',
    hitSlop: 6,
    accessibilityLabel: jumpToLatestLabel(props.hasNewRows),
    onPress: props.onPress,
  };
}
