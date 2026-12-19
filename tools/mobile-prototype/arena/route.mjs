import { guestProfile } from './profile.mjs';

const page = 'src/screens/independent/LanguageRegionScreen';

const header = 'src/components/ScreenHeader';

const noop = () => {};

let invoke;

export function pushLanguage() {
  if (!invoke) throw new Error('Arena route driver unavailable');
  invoke();
}

export function routes({ real, shim, React, read }) {
  for (const id of [
    page,
    page + '/styles',
    page + '/LocaleOption',
    header,
    header + '/subComponents/DefaultHeader',
    'src/components/HeadingText',
    'src/components/Spacer',
  ])
    real.add(id);
  invoke = () => {
    const ref = read('src/rootNavigation/NavigationRef');

    const { SCREEN_LANGUAGE_REGION, SCREEN_HOME } = read(
      'src/constants/ScreenNames',
    );

    if (ref.navigationRef.getCurrentRoute()?.name !== SCREEN_HOME)
      throw new Error('Push requires Home');
    console.error('source NavigationRef.push', SCREEN_LANGUAGE_REGION);
    ref.push(SCREEN_LANGUAGE_REGION);
  };

  const h = React.createElement;
  shim['react-native'].ScrollView = ({ contentContainerStyle, children }) =>
    h('View', { style: contentContainerStyle }, children);
  shim['src/components'].ScreenHeader = (props) =>
    [
      'homeScreen-header',
      'languageRegionScreen-header',
      'profileScreen-header',
    ].includes(props.testID)
      ? h(read(header).default, props)
      : null;
  Object.defineProperty(shim['assets/images/icons'], 'BackArrowIcon', {
    get: () => read('assets/images/icons/header/BackArrowIcon').default,
  });
  headerDependencies(shim);
  locales(shim);
  guestProfile({ real, shim, React, read });
}

function locales(shim) {
  const locales = [
    { tag: 'en-US', language: 'English', region: 'United States' },
    { tag: 'en-GB', language: 'English', region: 'United Kingdom' },
  ];

  shim['src/hooks/useLocales'] = { useLocales: () => ({ locales }) };
  shim['src/hooks/useLanguageRegion'] = {
    useLanguageRegion: () => ({ selectedLocale: 'en-US' }),
  };
}

function headerDependencies(shim) {
  shim['src/redux/slices/selectors'] = {
    selectLoyaltyTokenCount: () => 0,
    selectShouldShowLoyaltyTokenBadge: () => false,
  };
  shim['src/hooks/useWebUrls'] = { useWebUrls: () => ({}) };
  shim['src/hooks/usePublishHeaderHeight'] = { usePublishHeaderHeight: noop };
  shim['src/components/Separator'] = () => null;

  for (const part of [
    'PrimaryHeader',
    'DefaultHeaderWithCart',
    'SecondaryHeader',
    'SlabPackSeriesHeader',
    'SlabPackSeriesTransparentHeader',
    'SlabPackHeader',
    'HomeHeader',
    'LeftNavHeader',
    'AnimatedScreenHeader',
    'EditableScreenHeader',
    'ArenaClubOffersHeader',
    'OfferDetailsHeader',
    'OfferCreateAndCounterHeader',
    'MessageHeader',
  ])
    shim[header + '/subComponents/' + part] = {};
}
