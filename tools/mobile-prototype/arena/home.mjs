import { androidSvg } from './android-svg.mjs';
import { androidModal } from './modal.mjs';

const home = 'src/screens/tabs/Home';

const search = 'src/screens/independent/SearchHistory';

const hook = 'src/hooks/';

const component = 'src/components/';

const service = 'src/services/';

const none = () => null;

const noop = () => {};

const empty = () => ({});

export function configureHome({ real, shim, req, read, React }) {
  for (const id of [
    home + '/hook/useHomeData',
    home + '/config/homeSectionsConfig',
    'src/utils/enums',
    'src/utils/algolia/noopSearchClient',
    'src/screens/tabs/Search/v2/aiSearchVariant',
    'src/screens/tabs/Search/v2/searchInputModeHandoff',
    search,
    search + '/hook/useSearchHistoryHandler',
    component + 'SearchBox',
    component + 'SearchHistory/subViews/SearchHistoryList',
    component + 'SearchHistory/subViews/SearchHistoryListItem',
    service + 'SearchHistoryService',
    'src/redux/slices/searchHistorySlice',
  ])
    real.add(id);

  for (const id of [
    'react-redux',
    'react-instantsearch-core',
    '@reduxjs/toolkit',
  ])
    shim[id] = req(id);
  let store;
  Object.defineProperty(shim, 'src/redux/store', {
    get() {
      if (store) return store;
      const reducer = read('src/redux/slices/searchHistorySlice').default;
      store = shim['@reduxjs/toolkit'].configureStore({
        reducer: { searchHistory: reducer },
      });

      return store;
    },
  });
  fixtures(shim, req);
  homeHooks(shim);
  omitted(shim);
  controls(shim, read, React);

  if (process.env.PROBE_ANDROID_NAVIGATION === '1')
    shim['react-native-svg'] = androidSvg(req, React);
}

function localStorageFixture(shim) {
  const data = new Map();

  if (process.env.PROBE_HISTORY === '1')
    data.set('@searchHistory', ['rookie', 'basketball', 'local']);
  Object.assign(shim[service + 'StorageService'], {
    setJSON(k, v) {
      if (k === '@searchHistory' && process.env.PROBE_HISTORY === '1')
        console.error('source local history', JSON.stringify(v));
      data.set(k, v);
    },
    getJSON: (k) => data.get(k),
    setString: (k, v) => data.set(k, v),
    getString: (k) => data.get(k),
  });
}

function fixtures(shim, req) {
  localStorageFixture(shim);
  shim['src/utils/categories/categories.json'] = req(
    './src/utils/categories/categories.json',
  );
  shim['src/config/serviceEnvironmentConfig'] = {
    algoliaConfig: { ALGOLIA_DEFAULT_INDEX_NAME_ITEMS: 'local' },
  };
  shim['react-native-device-info'] = {};
  shim[service + 'LaunchSequenceService'].LAUNCH_POPUP_IDS = {};
  shim['src/contextProvider/modalVisibilityProvider/tabBarModalOwners'] = {
    TAB_BAR_MODAL_OWNERS: {},
  };
  shim['src/config/tolgeeConfig'].tolgeeTranslations = (key) =>
    key
      .split('.')
      .reduce(
        (obj, k) => obj?.[k],
        key.startsWith('mobile.') ? { mobile: shim.locale } : shim.locale,
      ) ?? key;
  shim[home + '/hook/useRecommendedAuctionsQuery'] = {
    useRecommendedAuctionsQuery: none,
  };
  shim[hook + 'useAbcTest'].useAbcTest = () => ({ isResolved: false });
}

function homeHooks(shim) {
  for (const name of [
    'useAppStoreUpdateBanner',
    'useTimeBoxBannerVisibility',
    'useTimeBoxIntroVisibility',
    'useCollectorPreferencesPrompt',
    'useFavoriteCard',
    'useAlgoliaTracking',
    'useLaunchPopup',
    'useOfferData',
    'useTabBarAwareSpacing',
  ])
    shim[hook + name] = { [name]: empty };

  for (const name of [
    'useCheckAuth',
    'useImpersonationNoticePending',
    'useTabScreenSafeAreaEdges',
  ])
    shim[hook + name] = { [name]: noop };
  shim[hook + 'useTrackEvent'] = {
    useTrackEvent: () => ({ trackAfterInteraction: noop }),
  };
  shim[hook + 'useReanimatedCleanup'] = {
    useMultiAnimationCleanup: () => ({ cancelAllAnimations: noop }),
  };
  shim[hook + 'useImageMemoryOptimization'] = {
    useImageMemoryOptimization: () => ({ clearMemoryCache: noop }),
  };
  shim[hook + 'impressions/useSectionPositions'] = {
    useSectionPositions: empty,
  };
  shim[home + '/hook/useHomeModuleImpressions'] = {
    useHomeModuleImpressions: () => ({ refreshModulePositions: noop }),
  };
  shim[home + '/homeSearchTracking'] = {
    trackHomeSearchPageViewed: () =>
      console.error('source Home search pressed'),
    trackHomeSearchStarted: noop,
  };
}

function omitted(shim) {
  shim['src/screens/tabs/Search/v2/openMarketplaceSearch'] = {};

  for (const id of [
    component + 'RafFloatingOfferHost',
    component + 'TimeBoxBanner',
    component + 'AppStoreUpdateBanner',
    'src/modals/TimeBoxIntroModal',
    'src/modals/CollectorPreferencesPromptSheet',
    home + '/subComponents/PackSearchIntroSheet',
    component + 'SearchBox/CyclingPlaceholder',
  ])
    shim[id] = none;

  for (const id of [
    'src/utils/firebase/firebaseMessaging',
    'src/utils/algolia/algoliaConfig',
    'src/utils/algolia/shufflePersonalizedHits',
    'src/utils/helpers/missionHelpers',
    'src/utils/helpers/timeBoxBannerNavigation',
    'src/data/homeCacheSnapshot',
    'src/data/resources/featuredCardsResources',
    'src/interfaces/mission.interface',
    home + '/subComponents/PackSearchIntroSheet/packSearchIntro',
    home + '/hook/useHomePackCandidates',
    home + '/subComponents/PacksForYouSection/usePacksForYou',
    'src/screens/tabs/PersonalizedHome/rows/MeasuredSection/MeasuredSection',
    home + '/subComponents/HomeListItem',
    home + '/subComponents/HomeSectionSkeleton',
  ])
    shim[id] = {};

  for (const suffix of [
    'NetworkService',
    'AuctionsService',
    'LoyaltyService',
    'AlgoliaInsightsService/types',
    'DpEventsService/trackEvent',
    'DpEventsService/personalization',
    'DpEventsService/itemProperties',
  ])
    shim[service + suffix] = {};
}

function controls(shim, read, React) {
  const h = React.createElement;
  shim['assets/images/icons'] = {
    get CloseIcon() {
      return read('assets/images/icons/common/CloseIcon').default;
    },
    get SearchIcon() {
      return read('assets/images/icons/search/SearchIcon').default;
    },
    get SearchBoxCrossIcon() {
      return read('assets/images/icons/search/SearchCrossIcon').default;
    },
  };
  shim['react-native-svg'] = {
    SvgXml({ xml }) {
      const asset = xml.trim();
      const size = /^<svg width="(\d+)" height="(\d+)"/.exec(asset);

      if (!size || /href|<!|<script|url\((?!#)/i.test(asset))
        throw new Error('Unsupported SVG');

      return h('View', {
        asset,
        style: { width: Number(size[1]), height: Number(size[2]) },
      });
    },
  };
  shim['src/components'] = {
    get SearchBox() {
      return read(component + 'SearchBox').default;
    },
    ScreenHeader: none,
    get SearchHistoryList() {
      return read(component + 'SearchHistory/subViews/SearchHistoryList')
        .default;
    },
    get Spacer() {
      return read(component + 'Spacer').default;
    },
  };
  listControls(shim, React);
}

function listControls(shim, React) {
  const h = React.createElement;
  const rn = shim['react-native'];
  rn.FlatList = ({
    style,
    ListHeaderComponent,
    data,
    testID,
    renderItem,
    keyExtractor,
    contentContainerStyle,
  }) => {
    if (testID === 'search-history-list') {
      if (data.length > 3) throw new Error('History list requires scrolling');

      return h(
        'View',
        { testID, style: contentContainerStyle },
        data.map((item, index) =>
          React.cloneElement(renderItem({ item, index }), {
            key: keyExtractor(item, index),
          }),
        ),
      );
    }

    if (data.length) throw new Error('Unsupported nonempty lists');

    return h('View', { style }, ListHeaderComponent);
  };

  rn.Modal =
    process.env.PROBE_ANDROID_IME === '1'
      ? androidModal(React, rn)
      : ({ visible, children }) =>
          visible
            ? h(
                'View',
                { testID: 'modal', style: rn.StyleSheet.absoluteFill },
                children,
              )
            : null;
  rn.KeyboardAvoidingView ??= 'View';
  shim['react-native-safe-area-context'].SafeAreaView = 'View';
}
