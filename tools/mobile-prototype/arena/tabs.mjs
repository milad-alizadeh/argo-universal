const nil = () => null;

const noop = () => {};

const pass = ({ children }) => children;

const empty = () => ({});

const home = 'src/screens/tabs/Home';

const tabs = 'src/rootNavigation/TabNavigation';

const stack = 'src/rootNavigation/stackNavigation/';

const service = 'src/services/';

const ctx = 'src/contextProvider/';

const hook = 'src/hooks/';

export function configureTabs(real, shim) {
  for (const id of [
    tabs,
    tabs + '/style',
    tabs + '/getTabRootStatus',
    tabs + '/resetToRoot',
    tabs + '/subComponents/floatingTabBarLayout',
    stack + 'SearchTabNavigationStack',
    stack + 'HomeTabNavigationStack',
    stack + 'style',
    stack + 'checkoutScreens',
    stack + 'stackUtils',
    'src/utils/navigation/tabStackUtils',
    hook + 'useInitialTabRoute',
    hook + 'useHomepagePersonalizationFlag',
    hook + 'useLatestRef',
    ctx + 'liquidGlassTabsProvider/LiquidGlassTabsContext',
    'src/screens/tabs/Search/v2/browseSearchFocus',
    'src/screens/tabs/HomeGate',
    home,
    home + '/style',
  ])
    real.add(id);

  for (const lane of ['SlabPack', 'Showroom', 'DigitalWallet'])
    shim[stack + lane + 'TabNavigationStack'] = () => {
      throw new Error('Unsupported ' + lane + ' tab');
    };

  contexts(shim);
  hooks(shim);
  sideEffects(shim);
}

function contexts(shim) {
  shim[ctx + 'digitalWalletProvider/DigitalWalletContext'].useWallet = empty;
  shim[ctx + 'deepLinkProvider/DeepLinkContext'].useDeepLinkContext =
    shim[hook + 'useDeepLink'].useDeepLink;
  shim[
    ctx + 'algoliaTrackingProvider/AlgoliaTrackingContext'
  ].useAlgoliaTrackingContext = () => ({ setIsInitialized: noop });
  shim[
    ctx + 'modalVisibilityProvider/ModalVisibilityContext'
  ].useModalVisibility = () => ({
    isModalVisible: false,
    setModalVisible: noop,
  });
  shim[ctx + 'leftNavDrawerProvider/LeftNavDrawerContext'].useLeftNavDrawer =
    () => ({ closeDrawer: noop });
  shim['src/utils/helpers/helpers'].isLiquidGlassSupported = false;
  shim['src/utils/helpers/walletHelpers'] = {
    getWalletDisplayBalanceCents: () => 0,
  };
  shim[service + 'LaunchDarklyService/hook/useLaunchDarkly'].useLaunchDarkly =
    () => ({
      isLDReady: true,
      timeBoxBannerConfig: { enabled: false },
      marketplaceFilterConfig: {},
    });
  shim[service + 'MixPanelService/personalizedHomeFlagStore'] = {
    getPersonalizedHomeFlag: () => false,
    subscribeToPersonalizedHomeFlag: () => noop,
    setPersonalizedHomeVisible: noop,
  };
  shim[service + 'MixPanelService/featureFlags'] = {
    persistVariantForNextLaunch: nil,
    getMixpanelExperimentVariant: async () => 'control',
    isLaunchPopupManagerEnabled: () => false,
  };
}

function hooks(shim) {
  for (const name of [
    'useFetchUnreadCountOnDrawerOpen',
    'useFetchAuctionsBadgeOnDrawerOpen',
    'useFetchLoyaltyTokenCountOnDrawerOpen',
    'useDynamicGestureControl',
    'useLanguageRegion',
  ])
    shim[hook + name] = { [name]: empty };
  shim[hook + 'useUserService'] = {
    useUserService: () => ({ saveUser: noop, retrieveUser: noop, user: null }),
  };
  shim[hook + 'useOfflineState'] = { useOfflineState: () => false };
  shim[hook + 'useTranslations'] = {
    useTranslations: () => shim['src/config/tolgeeConfig'].tolgeeTranslations,
  };
  shim['src/utils/locale/apiLocale'] = {};
  shim[service + 'DpEventsService/events/navigationEvents'] = {
    trackTabBarClicked: noop,
  };
  shim['src/config/navSource'].setNavSource = noop;
  shim['src/config/navSource'].NAV_SOURCE = {};
  shim[service + 'AlgoliaInsightsService'] = {};
  shim[service + 'UserService'] = {};
}

function sideEffects(shim) {
  for (const id of [
    'src/components/LeftNav/LeftNavDrawerOverlay',
    'src/rootNavigation/MaintenanceBanner',
    'src/modals/NewLanguageDetectedModal',
    tabs + '/subComponents/FloatingTabBarBackground',
    tabs + '/subComponents/TabBarIcon',
  ])
    shim[id] = nil;
  shim['src/components/OfflineBanner'] = { OfflineBanner: nil };
  shim['react-native-root-toast'] = {};
  shim['src/screens/independent/BulkOffers'] = {
    BulkOffersScreen: () => {
      throw new Error('Unsupported BulkOffers');
    },
  };
  shim['src/screens/tabs/Search'] = () => {
    throw new Error('Search route pending');
  };

  shim['src/screens/tabs/PersonalizedHome/PersonalizedHomeScreen'] = () => {
    throw new Error('Personalized home unsupported');
  };

  shim['src/components'] = {};
  shim['src/components/SafeAreaViewSync'] = pass;
}
