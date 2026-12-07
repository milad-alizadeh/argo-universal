import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { useSidebarGutterHeld } from '@repo/kit/sidebar-gutter';
import { SizeClass } from '@repo/kit/size-class/size-class';
import { DarkTheme, DefaultTheme } from 'expo-router';
import {
  MaterialTopTabBar,
  type MaterialTopTabBarProps,
  type MaterialTopTabEmitter,
  type MaterialTopTabNavigationOptions,
  MaterialTopTabView,
} from 'expo-router/js-top-tabs';
import {
  LinkingContext,
  LocaleDirContext,
  ThemeContext,
  ThemeProvider,
} from 'expo-router/react-navigation';
import { createContext, type ReactElement, use, useState } from 'react';
import {
  I18nManager,
  type KeyDownEvent,
  type LayoutChangeEvent,
  useColorScheme,
  View,
} from 'react-native';
import {
  type AppServerState,
  serverStateLabel,
  serverStateTone,
} from '#features/servers';
import { ServerTabArea, ServerTabScene } from './sessions-server-tab-layout';

interface SessionServerTab {
  id: string;
  name: string;
  needsAttention?: boolean;
}

export interface SessionsServerFilter {
  servers: readonly SessionServerTab[];
  states: ReadonlyMap<string, AppServerState>;
  selected: string;
  select: (id: string) => void;
}

interface ServerTabsProps extends SessionsServerFilter {
  renderServer: (id: string) => ReactElement;
}

const routeKey = (id: string): string => `server:${id}`;

const emitter: MaterialTopTabEmitter = {
  /* SAFETY: All top-tab events carry no data and have no listeners in this local view. */
  // oxlint-disable-next-line typescript/consistent-type-assertions
  emit: ((event) => ({
    ...event,
    defaultPrevented: false,
    preventDefault: () => {},
  })) as MaterialTopTabEmitter['emit'],
};

// These pages live in the Sessions list pane. The stack above it owns Session URLs.
const tabLinks = {
  options: { prefixes: [], getPathFromState: (): string => '' },
};

function moveTab(event: KeyDownEvent): void {
  const current = event.target;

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

  if (target === undefined || index < 0) return;

  event.preventDefault();
  tabs[target]?.focus();
  tabs[target]?.click();
}

/*
 * A tab's own 10px inset puts its Server dot left of the list's icons. This padding brings the dot to the icons' edge:
 * the list's side padding plus a row's 12px inset, less the tab's 10px. The desktop sidebar's column insets its list 8px, which the bar does not get, so there it is 8px plus the row's 12px, less the tab's 10px.
 */
const sidebarTabInset = 10;

/*
 * In the wide sidebar two Servers share the bar, so a tab is never wider than half of it and a long name ends in an
 * ellipsis rather than at the column's edge. With more Servers each tab keeps that half and the strip scrolls.
 * A phone shows every name in full and the strip slides left and right instead.
 * The cap sits on the label: the tab's own wrappers size to the unwrapped name, whatever the tab's width.
 */
const tabsPerBar = 2;

// The tab bar's own inset on each side of a tab's label.
const tabPadding = 10;

const ServerTabLabelMaxWidth = createContext<number | undefined>(undefined);

function labelWidth(
  barWidth: number,
  tabs: number,
  wide: boolean,
): number | undefined {
  if (!wide || barWidth === 0) return undefined;

  return barWidth / Math.min(tabs, tabsPerBar) - tabPadding * 2;
}

// Whether the tabs head the wide sidebar's list rather than a phone's page.
interface ServerTabsLayout {
  wide: boolean;
}

function ServerTabBar({
  wide,
  ...props
}: MaterialTopTabBarProps & ServerTabsLayout): ReactElement {
  const held = useSidebarGutterHeld();
  const [width, setWidth] = useState(0);

  const measure = (event: LayoutChangeEvent): void =>
    setWidth(event.nativeEvent.layout.width);

  return (
    <View onKeyDown={moveTab}>
      <View className="border-b border-border wide:mb-2">
        {/* Below the wide breakpoint the list sits 35px under the bar already; wide starts flush, so the bar keeps its own 8px. */}
        <View
          className={held ? undefined : 'pl-2 wide:pl-1.5'}
          style={held ? { paddingLeft: sidebarTabInset } : undefined}
        >
          <View onLayout={measure}>
            <ServerTabLabelMaxWidth
              value={labelWidth(width, props.state.routes.length, wide)}
            >
              <LinkingContext value={tabLinks}>
                <MaterialTopTabBar {...props} />
              </LinkingContext>
            </ServerTabLabelMaxWidth>
          </View>
        </View>
      </View>
    </View>
  );
}

interface ServerTabLabelProps {
  name: string;
  state: AppServerState;
  needsAttention: boolean;
  focused: boolean;
}

function ServerTabLabel({
  name,
  state,
  needsAttention,
  focused,
}: ServerTabLabelProps): ReactElement {
  const maxWidth = use(ServerTabLabelMaxWidth);

  return (
    <View
      className="min-w-0 shrink flex-row items-center gap-2"
      style={maxWidth === undefined ? undefined : { maxWidth }}
    >
      <View className="shrink-0">
        <StatusDot
          tone={needsAttention ? 'info' : serverStateTone(state)}
          testID="server-tab-status"
        />
      </View>
      <View className="shrink-0">
        <Icon name="computer" tone={focused ? 'neutral' : 'muted'} />
      </View>
      <View className="min-w-0 shrink">
        <Text
          role="body"
          tone={focused ? 'neutral' : 'muted'}
          numberOfLines={1}
        >
          {name}
        </Text>
      </View>
    </View>
  );
}

const phoneTabBar = (props: MaterialTopTabBarProps): ReactElement => (
  <ServerTabBar {...props} wide={false} />
);

const wideTabBar = (props: MaterialTopTabBarProps): ReactElement => (
  <ServerTabBar {...props} wide />
);

interface ServerTabPage {
  name: string;
  state: AppServerState;
  needsAttention: boolean;
}

function tabOptions(
  { name, state, needsAttention }: ServerTabPage,
  wide: boolean,
): MaterialTopTabNavigationOptions {
  return {
    title: name,
    // A phone slides between Servers, by a swipe or a press. In the wide sidebar a press replaces the Server's list without sliding rows through the pane (#2983).
    swipeEnabled: !wide,
    animationEnabled: !wide,
    tabBarScrollEnabled: true,
    tabBarItemStyle: { width: 'auto' },
    tabBarStyle: { backgroundColor: 'transparent', elevation: 0 },
    sceneStyle: { backgroundColor: 'transparent' },
    tabBarAccessibilityLabel: [
      name,
      serverStateLabel(state),
      ...(needsAttention ? ['Needs attention'] : []),
    ].join(', '),
    tabBarLabel: ({ focused }) => (
      <ServerTabLabel
        name={name}
        state={state}
        needsAttention={needsAttention}
        focused={focused}
      />
    ),
  };
}

interface ServerTabNavigation {
  routes: MaterialTopTabBarProps['state']['routes'];
  descriptors: MaterialTopTabBarProps['descriptors'];
}

function tabDescriptors(
  { servers, states, renderServer, selected }: ServerTabsProps,
  wide: boolean,
): ServerTabNavigation {
  const pages = servers.map(({ id, name, needsAttention = false }) => ({
    key: routeKey(id),
    id,
    name,
    needsAttention,
    state: states.get(id) ?? 'unreachable',
  }));

  const routes = pages.map(({ key }) => ({ key, name: key }));

  /* SAFETY: Expo's tab view and bar read only route, options and render from each descriptor. */
  // oxlint-disable-next-line typescript/consistent-type-assertions
  const descriptors = Object.fromEntries(
    pages.map(({ key, id, name, state, needsAttention }) => [
      key,
      {
        route: { key: undefined, name: key },
        options: tabOptions({ name, state, needsAttention }, wide),
        render: (): ReactElement => (
          <ServerTabScene selected={selected === id}>
            {renderServer(id)}
          </ServerTabScene>
        ),
      },
    ]),
  ) as MaterialTopTabBarProps['descriptors'];

  return { routes, descriptors };
}

export function SessionsServerTabs(props: ServerTabsProps): ReactElement {
  return (
    <SizeClass
      compact={<ServerTabs {...props} wide={false} />}
      wide={<ServerTabs {...props} wide />}
    />
  );
}

function ServerTabs({
  wide,
  ...props
}: ServerTabsProps & ServerTabsLayout): ReactElement {
  const theme = use(ThemeContext);
  const direction = use(LocaleDirContext);
  const dark = useColorScheme() === 'dark';

  const { routes, descriptors } = tabDescriptors(props, wide);

  const selectedKey = routeKey(props.selected);

  const index = Math.max(
    0,
    routes.findIndex(({ key }) => key === selectedKey),
  );

  const select = (key: string): void => {
    const id = props.servers.find((server) => routeKey(server.id) === key)?.id;

    if (id !== undefined) props.select(id);
  };

  return (
    <ThemeProvider value={theme ?? (dark ? DarkTheme : DefaultTheme)}>
      <LocaleDirContext
        value={direction ?? (I18nManager.isRTL ? 'rtl' : 'ltr')}
      >
        <ServerTabArea>
          <MaterialTopTabView
            state={{ routes, index }}
            descriptors={descriptors}
            emitter={emitter}
            navigateToTab={select}
            navigateToTabSync={select}
            tabBar={wide ? wideTabBar : phoneTabBar}
            safeAreaInsets={{ left: 0, right: 0 }}
          />
        </ServerTabArea>
      </LocaleDirContext>
    </ThemeProvider>
  );
}
