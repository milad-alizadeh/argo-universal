import {
  ExpoRoot,
  Stack,
  useIsFocused,
  useRouter,
  withLayoutContext,
} from 'expo-router';
import {
  DrawerRouter,
  useNavigationBuilder,
} from 'expo-router/react-navigation';
import {
  createContext,
  type ComponentProps,
  type ComponentType,
  type PropsWithChildren,
  type ReactElement,
  use,
  useEffect,
  useState,
} from 'react';
import { Button } from '#primitives/actions/button';
import { Text } from '#primitives/content/text';
import {
  ModalBackdropPage,
  PageFocusHook,
  useDrawnPage,
  usePageFocused,
  useStackBackdropPage,
} from './use-shown-page';

const SectionBackdrop = createContext(false);

// The Drawer router holds both descriptors, as the wide App keeps Settings and its backdrop attached.
function AttachedDrawer({ children }: PropsWithChildren): ReactElement {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(
    DrawerRouter,
    { children, initialRouteName: '(session)' },
  );

  return (
    <NavigationContent>
      {state.routes.map(({ key, name }) => (
        <SectionBackdrop
          key={key}
          value={
            name === '(session)' &&
            state.routes[state.index]?.name === 'settings'
          }
        >
          {descriptors[key]?.render()}
        </SectionBackdrop>
      ))}
    </NavigationContent>
  );
}

const ShownDrawer = withLayoutContext(AttachedDrawer);

type ScreenLayout = NonNullable<ComponentProps<typeof Stack>['screenLayout']>;

function Backdrop({
  routeKey,
  children,
}: PropsWithChildren<{ routeKey: string }>): ReactElement {
  const backdrop = use(SectionBackdrop);
  const drawn = useStackBackdropPage(routeKey, backdrop);

  return <ModalBackdropPage value={drawn}>{children}</ModalBackdropPage>;
}

const screenLayout: ScreenLayout = ({ children, route }) => (
  <Backdrop routeKey={route.key}>{children}</Backdrop>
);

function SessionStack(): ReactElement {
  return (
    <Stack screenLayout={screenLayout} screenOptions={{ animation: 'none' }} />
  );
}

function PageState({ name }: { name: string }): ReactElement {
  const focused = usePageFocused();
  const drawn = useDrawnPage();

  return (
    <>
      <Text testID={name}>
        {focused ? 'focused' : 'behind'} {drawn ? 'drawn' : 'hidden'}
      </Text>
      {focused && <Text testID={`${name}-preview`}>Preview mounted</Text>}
    </>
  );
}

function SessionList(): ReactElement {
  const router = useRouter();

  return (
    <>
      <PageState name="session-list" />
      <Button
        label="Open Session detail"
        onPress={() => router.push('/detail')}
      />
    </>
  );
}

function SessionDetail(): ReactElement {
  const router = useRouter();

  return (
    <>
      <PageState name="session-detail" />
      <Button label="Open Settings" onPress={() => router.push('/settings')} />
    </>
  );
}

function Settings(): ReactElement {
  const router = useRouter();

  return (
    <>
      <PageState name="settings" />
      <Button label="Close Settings" onPress={() => router.back()} />
    </>
  );
}

function routes(): ComponentProps<typeof ExpoRoot>['context'] {
  const files = new Map<string, { default: ComponentType }>([
    ['./_layout.js', { default: ShownDrawer }],
    ['./(session)/_layout.js', { default: SessionStack }],
    ['./(session)/index.js', { default: SessionList }],
    ['./(session)/detail.js', { default: SessionDetail }],
    ['./settings.js', { default: Settings }],
  ]);

  return Object.assign((key: string) => files.get(key), {
    keys: () => [...files.keys()],
    resolve: (key: string) => key,
    id: 'shown-page-drawer',
  });
}

export function ShownPageDrawerMock(): ReactElement {
  const [context] = useState(routes);

  const [address] = useState(() => window.location.href);

  useEffect(
    () => (): void =>
      window.history.replaceState(window.history.state, '', address),
    [address],
  );

  return (
    <PageFocusHook value={useIsFocused}>
      <ExpoRoot context={context} location="/" />
    </PageFocusHook>
  );
}
