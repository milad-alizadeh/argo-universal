import { frame } from '../frame.mjs';
import { runtimePlatform } from './runtime-platform.mjs';
import { touchControl } from './touch-control.mjs';

const noop = () => {};

const pass = ({ children }) => children;

const identity = (x) => x;

const fail = (e) => {
  throw e;
};

const empty = async () => {};

const log = { info: noop, warn: noop, error: fail };

function native(React) {
  const h = React.createElement;
  element = h;
  const touch = touchControl(React);

  let title;

  function Text({ children, style }) {
    const s = Object.assign({}, ...[style].flat(Infinity));
    title ??= children;

    return h(title === children ? 'Text' : 'Body', { style: s }, children);
  }

  return fields({ React, Text, touch });
}

function launchSettings(key) {
  if (key !== 'flagOverrides') return;

  if (process.env.ARENA_NORMAL !== '1')
    return JSON.stringify({ 'mobile-forced-upgrade-screen': true });

  if (process.env.ARENA_LOCALE_TEST === '1')
    return Buffer.from(
      JSON.stringify({ 'tolgee-localization': true }),
    ).toString('base64');
}

function fields({ React, Text, touch }) {
  return {
    AppRegistry: appRegistry(),
    Dimensions: {
      get: () => ({ width: 393, height: 760, scale: 2, fontScale: 1 }),
    },
    ...registry(),
    Platform: runtimePlatform(),
    View: 'View',
    Text,
    TextInput: 'Address',
    TouchableOpacity: touch,
    Pressable: touch,
    StatusBar: noop,
    Image: image,
    Animated: { createAnimatedComponent: identity },
    unstable_TextAncestorContext: React.createContext(false),
    StyleSheet: {
      hairlineWidth: 0.5,
      absoluteFill: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
      },
      create: identity,
      flatten: (s) => Object.assign({}, ...[s].flat(Infinity)),
    },
    Settings: { get: launchSettings },
    AppState: { addEventListener: () => ({ remove: noop }) },
    InteractionManager: { runAfterInteractions: noop },
    LogBox: { ignoreLogs: noop },
    Linking: {
      async openURL(url) {
        if (url !== 'https://apps.apple.com/app/id6499444724')
          throw new Error('Unexpected URL');
        console.error('source Linking.openURL intercepted', url);

        frame();
      },
    },
  };
}

const inert = {
  'src/config/logBoxLaunchArgument':
    'applyLaunchLogBoxMute applyLaunchLogBoxMuteFromInitialProps',
  'src/config/whyDidYouRender': 'applyWhyDidYouRender',
  'src/config/launchPopupsLaunchArgument':
    'applyLaunchPopupsArgument applyLaunchPopupsArgumentFromInitialProps',
  'src/mock/mockApiLaunchArgument':
    'applyLaunchMockApi applyLaunchMockApiFromInitialProps',
  'src/config/routeLaunchArgument':
    'readLaunchRoute readLaunchRouteFromInitialProps',
  'src/config/devSigninLaunchArgument':
    'readLaunchDevSignin readLaunchDevSigninFromInitialProps',
  'src/services/MixPanelService/NavigationTiming': 'recordAppStart',
  'src/config/onlineManagerConfig': 'initOnlineManager',
  'src/data/startupResources': 'hydrateStartupResources',
  'src/hooks/useAbcTest': 'prefetchAbcTestArm',
  'src/services/StorageService/migrate': 'migrateAsyncStorageToMMKV',
  'src/hooks/useAuthForegroundTracker': 'useAuthForegroundTracker',
  'src/hooks/useMixpanelForegroundRefresh': 'useMixpanelForegroundRefresh',
  'src/hooks/useCioForegroundRefresh': 'useCioForegroundRefresh',
  'src/services/MixPanelService': 'initializeMixPanel',
  'src/services/SeonService': 'initSeon',
  'src/utils/dataDog/dataDogConfig': 'createDatadogConfig',
  'src/services/LaunchDarklyService': 'getLDCClient initializeLDClient',
  'src/services/LaunchSequenceService': 'startRemoteLaunchPopupOverrideSync',
  'src/services/InAppReviewService': 'recordAppOpenAndMaybeReview',
  'src/utils/video/videoCompatFallbackReporter':
    'registerVideoCompatFallbackReporter',
  'src/services/DeepLinkService/deliveryCapture': 'startDeepLinkCapture',
  'src/utils/appReadiness': 'markAppReady',
  'src/components/AutomationMarkers': 'AppReadyMarker',
  'src/components/CodePushGate': 'CodePushGate',
  'react-native-screens': 'enableFreeze',
  '@react-native-firebase/messaging':
    'getMessaging setBackgroundMessageHandler',
  'react-native-notify-kit': 'onBackgroundEvent',
  'supertokens-react-native': 'init',
};

export function platform(React) {
  const rn = native(React);
  let flags = {};

  const bindings = {
    'react-native': rn,
    'react-native-config': { ENV: 'dev', AUTOMATION_OVERRIDES: 'true' },
    'src/config/apiConfig': {
      getApiBaseUrl: () => 'http://127.0.0.1:1',
      applyLaunchUrlOverridesFromInitialProps: noop,
    },
    'src/config/sentryConfig': {
      logError: fail,
      maybeInitSentryForDev: noop,
      persistSentryProfilingRates: noop,
      startBootstrapSpan: (f) => f(),
      startBootstrapStepSpan: (_, f) => f(),
    },
    'src/utils/logger/loggerConfig': { GENERAL_LOG: log, ANALYTICS_LOG: log },
    'src/contextProvider/launchDarklyDevOverridesProvider/LaunchDarklyDevOverridesContext':
      {
        setGlobalOverridesCache: (x) => {
          flags = x;
        },
      },
    'src/services/StorageService': {
      getJSON: () => flags,
      getString: noop,
      setJSON: noop,
    },
    '@launchdarkly/react-native-client-sdk': {
      LDProvider: pass,
      useBoolVariation: (key, fallback) => flags[key]?.value ?? fallback,
      useJsonVariation: (_, x) => x,
    },
    ...services(),
    ...visual(() => bindings.locale, rn.Platform.OS),
  };

  return complete(bindings);
}

function services() {
  return {
    'src/services/TrackingService': {
      requestTrackingAuthorization: async () => false,
    },
    'src/services/DeepLinkService/initialLinkSources': {
      hasInitialLink: async () => false,
    },
    'src/hooks/getStorybookPreference': {
      getStorybookPreference: () => ({ loadStorybookPreference: noop }),
    },
    'src/components/RootErrorBoundary': pass,
    'src/config/queryClient': {},
    '@tanstack/react-query': { QueryClientProvider: pass },
    '@sentry/react-native': { wrap: identity, captureException: fail },
    '@datadog/mobile-react-native': { DatadogProvider: pass },
    'react-native-gesture-handler': { GestureHandlerRootView: pass },
  };
}

function visual(readLocale, os) {
  return {
    'react-native-reanimated': {
      configureReanimatedLogger: noop,
      ReanimatedLogLevel: { warn: 1 },
      View: 'View',
      Easing: { inOut: noop },
      FadeIn: { duration: noop },
      useAnimatedStyle: (f) => f(),
      useSharedValue: (value) => ({ value }),
      withTiming: identity,
    },
    'react-native-bootsplash': { hide: empty, isVisible: async () => true },
    'react-native-video': Object.assign(image, { ViewType: {} }),
    '@react-native-community/blur': { BlurView: noop },
    'react-native-safe-area-context': {},
    'src/utils/helpers/helpers': {
      isIOS: os === 'ios',
      isAndroid: os === 'android',
    },
    'src/config/tolgeeConfig': {
      tolgeeTranslations: (key) =>
        key
          .split('.')
          .slice(1)
          .reduce((obj, k) => obj[k], readLocale()),
    },
  };
}

function complete(bindings) {
  for (const [id, list] of Object.entries(inert))
    bindings[id] = Object.fromEntries(list.split(' ').map((k) => [k, noop]));

  for (const id of [
    'src/utils/networkLogging/startEarly',
    'src/config/intlPolyfill',
    'src/config/fastImageEventRegistration',
    'react-native-url-polyfill/auto',
    'customerio-reactnative',
    'react-native-get-random-values',
    'src/data/resources/slabPackLandingResources',
    'src/services/SingularService',
    'src/services/UserStorageService',
    'src/services/SingularService/hybrid',
    'src/services/SingularService/shared',
    'src/services/DpEventsService',
    'src/services/CustomerIOService',
  ])
    bindings[id] = {};

  return bindings;
}

function registry() {
  return {
    TurboModuleRegistry: {
      get: (name) => {
        console.error('unsupported TurboModule', name);

        return null;
      },
    },
    UIManager: {
      getViewManagerConfig: (name) => {
        console.error('unsupported manager', name);

        return null;
      },
    },
  };
}

function appRegistry() {
  return {
    registerComponent(name, get) {
      this.name = name;
      this.Root = get();
    },
  };
}

function image({ source, style, resizeMode = 'cover' }) {
  if (process.env.ARENA_MEDIA !== '1' && typeof source !== 'string')
    return null;

  return element('View', { asset: source, style, resizeMode });
}

let element;
