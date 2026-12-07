import {
  BackgroundFreeze,
  ScreenBesideList,
  PhoneConnectionBanner,
} from '@repo/client';
import { useWide } from '@repo/client/size-class';
import { ModalBackdropPage, useStackTopPage } from '@repo/kit/use-shown-page';
import type { Stack } from 'expo-router';
import { useAnimatedHeaderHeight } from 'expo-router/native-stack';
import { useNavigationState } from 'expo-router/react-navigation';
import type * as React from 'react';
import { use, type ComponentProps, type PropsWithChildren } from 'react';
import { Platform, View } from 'react-native';
import { SectionBackdropVisibility } from './frame-presentation';
import { RepairDeepLinkStack } from './repair-deep-link-stack';
import { ReturnToOrigin } from './return-destination';
import { keepsSessionPage } from './session-page-kept';

type ScreenLayout = NonNullable<ComponentProps<typeof Stack>['screenLayout']>;

type ScreenLayoutProps = Parameters<ScreenLayout>[0];

interface BannerProps {
  overHeader: boolean;
  allServers: boolean;
}

// Under a header that floats over the screen, the banner moves down by the header's height, as the stack reports it.
function UnderHeaderBanner({
  overHeader,
  allServers,
}: BannerProps): React.JSX.Element {
  const headerHeight = useAnimatedHeaderHeight();

  return (
    <PhoneConnectionBanner
      headerHeight={overHeader ? headerHeight : undefined}
      allServers={allServers}
    />
  );
}

// The phone shell's Connection banner floats under the screen's header; a wide window's sits over the panes.
function NarrowBanner(props: BannerProps): React.JSX.Element | null {
  return useWide() ? null : <UnderHeaderBanner {...props} />;
}

// A screen under another screen of its section, such as a Project under Projects, which keeps its Back beside the list.
const nestedScreen = (route: { name: string }): boolean =>
  route.name.includes('/') && !route.name.endsWith('/index');

// A wide window shows a page beside its list with no Back to return with.
function NarrowReturn(): React.JSX.Element | null {
  return useWide() ? null : <ReturnToOrigin />;
}

// The stack's local top stays drawn when Settings blurs its parent drawer.
function PageVisibility({
  routeKey,
  hideOlderPages,
  bounded,
  children,
}: PropsWithChildren<{
  routeKey: string;
  hideOlderPages: boolean;
  bounded: boolean;
}>): React.JSX.Element {
  const backdrop = use(SectionBackdropVisibility);
  const top = useStackTopPage(routeKey);

  const kept = useNavigationState((state) =>
    keepsSessionPage(state.routes, routeKey),
  );

  return (
    <View
      className={hideOlderPages && !top ? 'flex-1 web:invisible' : 'flex-1'}
    >
      <ModalBackdropPage value={backdrop && top}>
        {kept || !bounded ? children : null}
      </ModalBackdropPage>
    </View>
  );
}

interface PagePolicy {
  allServers: boolean;
  hideOlderPages: boolean;
  bounded: boolean;
}

// The screen keeps its place in the tree at every width. The freeze stays inside the page, below the stack (see BackgroundFreeze).
function layout(
  { children, options, route }: ScreenLayoutProps,
  { allServers, hideOlderPages, bounded }: PagePolicy,
): React.JSX.Element {
  return (
    <PageVisibility
      routeKey={route.key}
      hideOlderPages={hideOlderPages}
      bounded={bounded}
    >
      <ScreenBesideList value={!nestedScreen(route)}>
        <BackgroundFreeze>{children}</BackgroundFreeze>
      </ScreenBesideList>
      <NarrowBanner
        overHeader={options.headerTransparent === true}
        allServers={allServers}
      />
      <NarrowReturn />
      <RepairDeepLinkStack />
    </PageVisibility>
  );
}

export const screenLayout: ScreenLayout = (props) =>
  layout(props, { allServers: false, hideOlderPages: false, bounded: false });

// A wide window draws only the shown Sessions page and the one Back returns to; deeper pages remount when reached.
function SessionsScreen(props: ScreenLayoutProps): React.JSX.Element {
  const bounded = useWide() && props.route.name === '[id]';

  return layout(props, {
    allServers: props.route.name === 'index',
    hideOlderPages: true,
    bounded,
  });
}

export const sessionsScreenLayout: ScreenLayout = (props) =>
  Platform.OS === 'web' ? (
    <SessionsScreen {...props} />
  ) : (
    layout(props, {
      allServers: props.route.name === 'index',
      hideOlderPages: false,
      bounded: false,
    })
  );
