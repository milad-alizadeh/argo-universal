import {
  AppProviders,
  AppServerListeners,
  ChartPreviewDocument,
  isChartPreviewDocument,
  PortalProvider,
  NavigationProvider,
  type DesktopBridge,
  DeviceNotificationsContext,
  SessionBadge,
  SymbolImagesProvider,
  Toaster,
  useRestoredThemeChoice,
  useTextSizeKeys,
} from '@repo/client';
import '../../global.css';
import { registerDevMenuItems, setToolsButtonVisible } from 'expo-dev-client';
import { router, useUnstableGlobalHref } from 'expo-router';
import { ThemeProvider } from 'expo-router/react-navigation';
import { StatusBar } from 'expo-status-bar';
import type * as React from 'react';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { useUniwind, withUniwind } from 'uniwind';
import { DevScreenAwake } from '@/lib/dev-screen-awake';
import { watchFontScale } from '@/lib/font-scale-watch';
import { holdPhonesInPortrait } from '@/lib/phone-orientation';
import { useNavigationTheme } from '@/lib/theme';
import {
  VoiceGlowBenchmark,
  voiceGlowBenchmarkMode,
} from '@/lib/voice-glow-benchmark';
import { useWindowBackground } from '@/lib/window-background';
import { useAppNotifications } from '@/navigation/phone-notifications';
import { RootNavigationHost } from '@/navigation/root-navigation-host';
import { sessionRelaunch } from '@/navigation/session-relaunch';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

// The dev menu exists only in native development builds; on web it throws.
if (__DEV__ && Platform.OS !== 'web') {
  // Expo draws its iOS shortcut in a window above the app, including modals.
  if (Platform.OS === 'ios') setToolsButtonVisible(false);

  void registerDevMenuItems([
    {
      name: 'Open Storybook',
      callback: (): void => router.push('/storybook'),
      shouldCollapse: true,
    },
  ]);
}

holdPhonesInPortrait();

watchFontScale();

declare global {
  interface Window {
    // Set by the desktop preload script.
    argo?: DesktopBridge;
  }
}

/*
 * The Server on this Device. Electron's preload gives its URL, and the web App is served beside it. A phone or tablet
 * runs none and pairs with one instead, unless a dev build points it at a Server with EXPO_PUBLIC_ARGO_SERVER_URL.
 */
const serverUrl =
  globalThis.window?.argo?.serverUrl ??
  process.env.EXPO_PUBLIC_ARGO_SERVER_URL ??
  (Platform.OS === 'web' ? 'ws://127.0.0.1:7337' : undefined);

const renderSymbolImage = globalThis.window?.argo?.symbols?.render;

const RootView = withUniwind(GestureHandlerRootView);

export default function RootLayout(): React.JSX.Element {
  if (isChartPreviewDocument()) return <ChartPreviewDocument />;
  const benchmarkMode = voiceGlowBenchmarkMode();

  if (benchmarkMode) return <VoiceGlowBenchmark mode={benchmarkMode} />;

  return (
    // The phone drawer's gestures need this root; it sits on the content surface, as the window does.
    <RootView className="flex-1 bg-content">
      {__DEV__ && (Platform.OS === 'ios' || Platform.OS === 'android') && (
        <DevScreenAwake />
      )}
      {/* Screens follow the keyboard frame by frame through this. */}
      <KeyboardProvider>
        <SymbolImagesProvider render={renderSymbolImage}>
          <RestoredApp />
        </SymbolImagesProvider>
      </KeyboardProvider>
    </RootView>
  );
}

// The first screen waits for the theme chosen in Settings › Appearance, so it never flashes the system one.
function RestoredApp(): React.JSX.Element | null {
  if (!useRestoredThemeChoice()) return null;

  return (
    <AppProviders
      serverUrl={serverUrl}
      conversation={{ desktop: globalThis.window?.argo !== undefined }}
    >
      <ThemedApp />
    </AppProviders>
  );
}

function ThemedApp(): React.JSX.Element {
  const { theme } = useUniwind();
  useWindowBackground();
  useTextSizeKeys();

  return (
    <ThemeProvider value={useNavigationTheme()}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <PortalProvider>
        <RootNavigator />
      </PortalProvider>
      <Toaster />
    </ThemeProvider>
  );
}

function RootNavigator(): React.JSX.Element {
  const notifications = useAppNotifications();

  return (
    <NavigationProvider>
      <DeviceNotificationsContext value={notifications}>
        <RootNavigationHost />
        {Platform.OS === 'ios' && <SessionRelaunchRecorder />}
        <SessionBadge />
        <AppServerListeners />
      </DeviceNotificationsContext>
    </NavigationProvider>
  );
}

function SessionRelaunchRecorder(): null {
  const href = useUnstableGlobalHref();
  useEffect(() => {
    if (href) void sessionRelaunch.remember(href).catch(() => {});
  }, [href]);

  return null;
}
