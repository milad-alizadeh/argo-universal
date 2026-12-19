const profile = 'src/screens/independent/Profile';

const comp = 'src/components/';

const header = comp + 'ScreenHeader/subComponents/';

export function guestProfile({ real, shim, React, read }) {
  for (const id of [
    header + 'HomeHeader',
    comp + 'MenuButton',
    comp + 'Buttons/BadgeButton',
    profile,
    ...[
      'hook/useProfileData',
      'config/menuKeys',
      'config/menuItems',
      'config/menuSections',
      'subComponents/ProfileRow',
      'subComponents/AppVersionRow',
      'subComponents/ProfileSectionHeader',
    ].map((x) => profile + '/' + x),
  ])
    real.add(id);
  installIcons(shim, read);
  parts(shim, read);
  sectionList(shim, React);
}

function installIcons(shim, read) {
  const icons = shim['assets/images/icons'];
  shim['assets/images/icons/'] = icons;

  for (const path of [
    'header/MenuIcon',
    'tabBar/TabGradingIcon',
    ...[
      'ContactUs',
      'HelpCenter',
      'MyShowroom',
      'PrivacyPolicy',
      'RetrieveCards',
      'TermsOfService',
    ].map((name) => 'profile/Profile' + name + 'Icon'),
    'profile/ProfileRightChevronIcon',
    'profile/ProfileLanguageRegionIcon',
  ])
    Object.defineProperty(icons, path.split('/')[1], {
      get: () => read('assets/images/icons/' + path).default,
    });
  shim['assets/images/icons/messages/HeaderMessageIcon'] = {};
  shim[header + 'ProfileAvatarButton'] = {};
  shim['src/contextProvider/cartProvider/CartContext'].useCart = () => ({
    getCartItemCount: () => 0,
  });
  shim[
    'src/contextProvider/streamConnectionProvider/StreamConnectionContext'
  ].useStreamConnection = () => ({});
}

// This short guest menu fits in the viewport. No scrolling or virtualization.
function sectionList(shim, React) {
  shim['react-native'].SectionList = ({
    testID,
    style,
    sections,
    renderItem,
    renderSectionHeader,
  }) => {
    if (testID !== 'profile-settings-list')
      throw new Error('Unsupported SectionList');

    return React.createElement(
      'View',
      { style, testID },
      sections.map((section) =>
        React.createElement(
          React.Fragment,
          { key: section.data.map((i) => i.key).join('-') },
          renderSectionHeader({ section }),
          section.data.map((item, index) =>
            React.createElement(
              React.Fragment,
              { key: item.key },
              renderItem({ item, index, section }),
            ),
          ),
        ),
      ),
    );
  };
}

function parts(shim, read) {
  shim['src/utils/helpers/helpers'].isEmptyORNullORUndefined = (x) =>
    x == null || x === '' || x === 'null';
  shim['src/utils/helpers/helpers'].getAppCurrentVersion = () => '5.2.45';
  const rows = profile + '/subComponents';
  shim[rows] = {};

  for (const id of ['ProfileRow', 'ProfileSectionHeader', 'AppVersionRow'])
    Object.defineProperty(shim[rows], id, {
      get: () => read(rows + '/' + id).default,
    });
  shim['src/hooks/useSignOut'] = {
    useSignOut: () => () => {
      throw new Error('Unsupported sign out');
    },
  };
  shim['src/redux/slices/auctionSlice'] = {
    selectAuctionsNotificationsNumber: () => 0,
  };
  shim['src/config/otaPreview'] = { hasOtaPreviewOverride: () => false };

  for (const id of [
    'src/services/NotificationPreferencesService',
    'src/rootNavigation/navigationTypes',
    '@react-native-clipboard/clipboard',
    'src/services/DpEventsService/events/loginEvents',
    'src/services/DpEventsService/events/retrievalEvents',
    'src/modals/DevPanelModal',
    'src/services/UserService',
    'src/services/UserStorageService',
    'src/redux/slices/userSlice',
  ])
    shim[id] ??= {};
  shim['src/services/DpEventsService/trackEvent'].trackEvent = (name, params) =>
    console.error('source local analytics', name, params?.navigate);
}
