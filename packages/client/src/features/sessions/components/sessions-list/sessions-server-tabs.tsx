import { easingCurve, motionDuration } from '@repo/kit/motion';
import { Text } from '@repo/kit/primitives/content/text';
import { ListHeaderRow } from '@repo/kit/primitives/lists/list';
import { Skeleton } from '@repo/kit/primitives/status/skeleton';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { type ReactElement, useState } from 'react';
import {
  type KeyDownEvent,
  type LayoutRectangle,
  Pressable,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import {
  type AppServerState,
  serverStateLabel,
  serverStateTone,
} from '#features/servers';

interface ServerTab {
  id: string;
  name: string;
}

interface SessionsServerTabsProps {
  servers: readonly ServerTab[];
  states: ReadonlyMap<string, AppServerState>;
  selected: string | null;
  onSelect: (serverId: string | null) => void;
}

type TabPosition = Pick<LayoutRectangle, 'x' | 'width'>;

const { x1, y1, x2, y2 } = easingCurve.decelerate;

const timing = {
  duration: motionDuration.enter,
  easing: Easing.bezier(x1, y1, x2, y2),
};

function TabIndicator({ x, width }: TabPosition): ReactElement {
  const style = useAnimatedStyle(() => ({
    width: withTiming(width, timing),
    transform: [{ translateX: withTiming(x, timing) }],
  }));

  return (
    <Animated.View
      className="absolute bottom-0 left-0 h-0.5 rounded-full bg-accent"
      style={style}
      pointerEvents="none"
    />
  );
}

interface TabProps {
  id: string | null;
  name: string;
  state?: AppServerState;
  selected: boolean;
  onSelect: SessionsServerTabsProps['onSelect'];
  onMeasure: (id: string | null, layout: TabPosition) => void;
}

function moveTab(event: KeyDownEvent): void {
  const current = event.currentTarget;

  if (typeof HTMLElement === 'undefined' || !(current instanceof HTMLElement))
    return;

  const list = current.closest('[role="tablist"]');
  const tabs = [...(list?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
  const index = tabs.indexOf(current);

  const target = new Map([
    ['ArrowLeft', (index + tabs.length - 1) % tabs.length],
    ['ArrowRight', (index + 1) % tabs.length],
    ['Home', 0],
    ['End', tabs.length - 1],
  ]).get(event.nativeEvent.key);

  if (target === undefined) return;

  event.preventDefault();
  tabs[target]?.focus();
  tabs[target]?.click();
}

function Tab({
  id,
  name,
  state,
  selected,
  onSelect,
  onMeasure,
}: TabProps): ReactElement {
  return (
    <Pressable
      role="tab"
      tabIndex={selected ? 0 : -1}
      accessibilityLabel={state ? `${name}, ${serverStateLabel(state)}` : name}
      accessibilityState={{ selected }}
      aria-selected={selected}
      onKeyDown={moveTab}
      onLayout={({ nativeEvent }) => onMeasure(id, nativeEvent.layout)}
      onPress={() => onSelect(id)}
      className="min-h-11 max-w-56 shrink-0 flex-row items-center gap-2 rounded-md px-3 web:hover:bg-hover web:active:bg-pressed"
    >
      {state && <StatusDot tone={serverStateTone(state)} />}
      <Text role="body" tone={selected ? 'neutral' : 'muted'} numberOfLines={1}>
        {name}
      </Text>
    </Pressable>
  );
}

// The filter stays available while the chosen Server's list is loading.
export function SessionsServerTabs({
  servers,
  states,
  selected,
  onSelect,
}: SessionsServerTabsProps): ReactElement {
  const [layouts, setLayouts] = useState(new Map<string | null, TabPosition>());

  const active = layouts.get(selected);

  const onMeasure = (id: string | null, { x, width }: TabPosition): void => {
    setLayouts((previous) => {
      const former = previous.get(id);

      return former?.x === x && former.width === width
        ? previous
        : new Map(previous).set(id, { x, width });
    });
  };

  return (
    <Skeleton.Ignore>
      <ListHeaderRow>
        <View
          role="tablist"
          accessibilityLabel="Servers"
          className="mb-2 flex-row gap-1 border-b border-border"
        >
          <Tab
            id={null}
            name="All"
            selected={selected === null}
            {...{ onSelect, onMeasure }}
          />
          {servers.map(({ id, name }) => (
            <Tab
              key={id}
              id={id}
              name={name}
              state={states.get(id) ?? 'unreachable'}
              selected={selected === id}
              {...{ onSelect, onMeasure }}
            />
          ))}
          {active && <TabIndicator {...active} />}
        </View>
      </ListHeaderRow>
    </Skeleton.Ignore>
  );
}
