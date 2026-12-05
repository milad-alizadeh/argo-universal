import {
  ScreenMenuContext,
  ScreenNavigationEnabled,
} from '@repo/kit/primitives/scaffolds/screen';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { createContext, type ReactElement, use } from 'react';
import type { ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';
import type {
  ServerTabAreaProps,
  ServerTabSceneProps,
} from './sessions-server-tab-layout';

const HeaderScrollScope = createContext(false);

const HeaderScroll = requireOptionalNativeModule('ArgoHeaderScroll')
  ? requireNativeView<ViewProps & { selected: boolean }>('ArgoHeaderScroll')
  : undefined;

const sceneStyle = { flex: 1 };

export function ServerTabArea({ children }: ServerTabAreaProps): ReactElement {
  const enabled = use(ScreenNavigationEnabled);
  const menu = use(ScreenMenuContext);

  if (!enabled || !menu) return children;

  return (
    <HeaderScrollScope value>
      <SafeAreaView edges={{ top: true }}>{children}</SafeAreaView>
    </HeaderScrollScope>
  );
}

export function ServerTabScene({
  children,
  selected,
}: ServerTabSceneProps): ReactElement {
  const inHeader = use(HeaderScrollScope);

  if (!inHeader || !HeaderScroll) return children;

  return (
    <HeaderScroll selected={selected} style={sceneStyle}>
      {children}
    </HeaderScroll>
  );
}
