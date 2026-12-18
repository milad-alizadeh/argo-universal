import { EventEmitter } from 'node:events';

const pass = ({ children }) => children;

const omit = () => null;

const idle = () => {};

const active = 'src/contextProvider/';

const routes = 'src/rootNavigation/';

const auth = 'src/screens/auth/newAuth/';

const services = 'src/services/';

export function guest(real, shim) {
  for (const id of [
    'src/constants/ScreenNames',
    'src/config/routeLaunchArgument',
    'src/utils/appLifecycle',
    'src/buildProvidersTree',
    'src/hooks/useAuthNavigation',
    'src/interfaces/collectorTaxonomy.interface',
    active + 'combinedProvider/CombinedProvider',
    active + 'themeProvider/ThemeContext',
    active + 'authProvider/AuthContext',
    active + 'guestModeProvider/GuestModeContext',
    routes + 'RootNavigation',
    routes + 'RootComponent',
    routes + 'NavigationRef',
    routes + 'stackNavigation/commonAppScreens',
    routes + 'stackNavigation/AuthFlowNavigationStack/authFlowRouteOptions',
    routes + 'stackNavigation/AuthFlowNavigationStack/onboardingStepOptions',
    auth + 'CollectorPreferences/collectorPreferencesEntry',
  ])
    real.add(id);
  providers(shim);
  overlays(shim);
  offline(shim);
  runtime(shim);
}

function providers(shim) {
  for (const [name, Provider] of [
    ['cartProvider/Cart', 'CartProvider'],
    ['digitalWalletProvider/DigitalWallet', 'WalletProvider'],
    ['algoliaTrackingProvider/AlgoliaTracking', 'AlgoliaTrackingProvider'],
    ['modalVisibilityProvider/ModalVisibility', 'ModalVisibilityProvider'],
    ['streamConnectionProvider/StreamConnection', 'StreamConnectionProvider'],
    ['leftNavDrawerProvider/LeftNavDrawer', 'LeftNavDrawerProvider'],
    ['deepLinkProvider/DeepLink', 'DeepLinkProvider'],
    ['kycProvider/KycGate', 'KycGateProvider'],
  ])
    shim[active + name + 'Context'] = { [Provider]: pass };
  shim[active + 'kycProvider/KycStatusContext'] = {
    KycStatusProvider: pass,
    KycRestrictedGate: pass,
  };
  shim[active + 'tolgeeProvider/TolgeeProvider'] = pass;
  shim[
    active + 'launchDarklyDevOverridesProvider/LaunchDarklyDevOverridesContext'
  ].LaunchDarklyDevOverridesProvider = pass;
  shim['react-redux'] = { Provider: pass };
  shim['redux-persist/integration/react'] = { PersistGate: pass };
  shim['src/components/BottomSheet'] = { BottomSheetModalProvider: pass };
  shim[services + 'LaunchSequenceService'].startLaunchPopupUserSync = idle;
}

function overlays(shim) {
  for (const name of [
    'AppIconBadgeSync',
    'WebViewSessionPrimer',
    'GlobalInAppCIOToast',
    'CioInlineToastHost',
    'RepackLineToastHost',
    'SignUpBufferHost',
    'TokenGrantSheetHost',
    'RafPostPurchaseHost',
    'RafIntroModalHost',
    'WatchlistRejectionModalHost',
    'ImpersonationNoticeSheetHost',
    'KycGateSheetHost',
    'NetworkLoggerBottomSheet',
    'ReportFullyDisplayed',
  ])
    shim['src/components/' + name] = omit;
  shim['src/components/WebViewSessionPrimer'] = { WebViewSessionPrimer: omit };

  for (const name of [
    'ABTestTracker',
    'AutoPerformanceTracker',
    'SentryUserHandler',
    'MixpanelUserHandler',
  ])
    shim['src/components/' + name] = { [name]: omit };
  shim['src/components/AutomationMarkers'].SessionStateMarker = omit;
  shim['src/modals/OtaUpdateModal'] = omit;
  shim['src/modals/DevPanelModal'] = { DevPanelHost: omit };
  shim[routes + 'HolidayAppIconSync'] = omit;
  shim['src/screens/tabs/PersonalizedHome/PersonalizedHomePrefetcher'] = omit;
  shim['src/screens/independent/KycQaMenu'] = () => {
    throw new Error('Unsupported KycQaMenu');
  };
}

function offline(shim) {
  const store = new Map();
  Object.assign(shim[services + 'StorageService'], {
    getBoolean: (k) => store.get(k),
    setBoolean: (k, v) => {
      store.set(k, v);
      console.error('fixture boolean', k, v);
    },
    remove: (k) => store.delete(k),
  });
  Object.assign(shim[services + 'DeepLinkService/initialLinkSources'], {
    getLaunchGeneration: () => 1,
    isCurrentLaunch: (n) => n === 1,
  });
  shim[services + 'DeepLinkService/startupCoordination'] = {
    whenColdStartLinkSettled: async () => 'settled',
  };
  shim['src/hooks/useDeepLink'] = {
    useDeepLink: () => ({ resetNavigation: async () => {} }),
  };
  shim[services + 'AuthService'] = { userSessionExists: async () => false };
  shim[services + 'LaunchDarklyService/hook/useLaunchDarkly'] = {
    useLaunchDarkly: () => ({ isLDReady: true }),
  };
  shim[services + 'UserStorageService'].getUserId = async () => null;
  shim['src/utils/eventEmitter'] = { event: new EventEmitter() };

  for (const id of [
    'src/redux/store',
    'src/redux/slices/userSlice',
    services + 'CollectorTaxonomyService',
    services + 'GuestModeNavigationService',
    services + 'MixPanelService/AccountMixpanelEvents',
    services + 'DeepLinkService/deliveryOwner',
    auth + 'shared/signUpSession',
    auth + 'shared/signUpKycAttempt',
    auth + 'signUpDraft',
  ])
    shim[id] = {};
}

function telemetry(shim) {
  Object.assign(shim['src/config/sentryConfig'], {
    registerNavigationContainer: idle,
    endActiveNavigationSpan: () =>
      console.error('source offline arena span end'),
    addBreadcrumb: idle,
  });
  offlineServices(shim);
  shim['src/config/datadogConfig'] = { initNavigationTracking: idle };
  shim['src/config/navSource'] = { applyDefaultNavSourceIfNeeded: idle };
  shim['src/hooks/useDevNetworkLogger'] = { useDevNetworkLogger: () => ({}) };
  shim['src/hooks/useAppStateActiveThrottle'] = idle;
  shim['src/utils/logger/loggerConfig'].AUTH_LOG =
    shim['src/utils/logger/loggerConfig'].GENERAL_LOG;
  shim[services + 'CustomerIOService'].trackCioScreen = (name) =>
    console.error('source navigation state', name);
  Object.assign(shim[services + 'MixPanelService/NavigationTiming'], {
    recordNavAction: idle,
    recordNavStart: idle,
    recordFirstRender: idle,
    getPreviousScreenName: idle,
    setPreviousScreenName: idle,
  });
  shim[services + 'MixPanelService/MixPanelUtils'] = {
    trackPagePerformance: idle,
  };
}

function runtime(shim) {
  telemetry(shim);
  const rn = shim['react-native'];
  animation(rn);
  inputRuntime(rn, shim);
}

function inputRuntime(rn, shim) {
  rn.Keyboard = { addListener: () => ({ remove: idle }), dismiss: idle };
  rn.Easing = {
    in: (x) => x,
    out: (x) => x,
    inOut: (x) => x,
    linear: (x) => x,
    bezier: () => (x) => x,
  };
  Object.assign(rn.Linking, {
    getInitialURL: async () => null,
    addEventListener: () => ({ remove: idle }),
  });
  Object.assign(rn, {
    BackHandler: { addEventListener: () => ({ remove: idle }) },
    I18nManager: { isRTL: false, getConstants: () => ({ isRTL: false }) },
    useWindowDimensions: rn.Dimensions.get,
  });
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  Object.assign(shim['react-native-safe-area-context'], {
    SafeAreaProvider: pass,
    useSafeAreaInsets: () => insets,
    initialWindowMetrics: {
      insets,
      frame: { ...rn.Dimensions.get(), x: 0, y: 0 },
    },
  });
}

class Scalar {
  stopAnimation() {}
  interpolate({ inputRange, outputRange }) {
    const [a, b] = inputRange,
      [x, y] = outputRange;

    return x + (y - x) * ((this.value - a) / (b - a));
  }
  toJSON() {
    return this.value;
  }
  constructor(value) {
    this.value = value;
  }
  setValue(value) {
    this.value = value;
  }
  __getValue() {
    return this.value;
  }
}

function animation(rn) {
  rn.useAnimatedValue = (v) => new Scalar(v);
  Object.assign(rn.Animated, {
    timing: (v, { toValue }) => ({
      start(done) {
        v.setValue(toValue);
        done?.({ finished: true });
      },
    }),
    parallel: (list) => ({
      start(done) {
        for (const item of list) item.start();
        done?.({ finished: true });
      },
    }),
    Value: Scalar,
    View: 'View',
    add: (a, b) => ({ __getValue: () => a.__getValue() + b }),
    event:
      ([mapping], options) =>
      (e) => {
        for (const [key, value] of Object.entries(mapping.nativeEvent))
          value.setValue(e.nativeEvent[key]);

        if (mapping.nativeEvent.progress && mapping.nativeEvent.goingForward) {
          const { progress, closing, goingForward } = mapping.nativeEvent;
          console.error(
            'source animated progress',
            e.nativeEvent.target,
            progress.__getValue(),
            closing.__getValue(),
            goingForward.__getValue(),
          );
        }

        options.listener?.(e);
      },
  });
}

function offlineServices(shim) {
  shim['@sentry/react-native'].appLoaded = idle;
  shim['src/services/DpEventsService'].flushDpEvents = async () =>
    console.error('source offline arena flush');
  shim['supertokens-react-native'].doesSessionExist = async () => {
    console.error('source offline arena session check');

    return false;
  };
}
