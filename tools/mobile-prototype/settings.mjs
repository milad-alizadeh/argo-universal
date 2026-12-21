import { installAppearance } from './appearance.mjs';
import { disclosure } from './disclosure.mjs';
import { pageScreens } from './navigation/pages.mjs';
import { settingsStack } from './navigation/routes.mjs';

// One compact phone route per isolated JS process.
export function phone({ React, bindings, load, client }) {
  disclosure({ React, bindings, load, client });
  const feature = (path) => load(client + '/features/' + path);
  const { ConnectionContext } = feature('connection/stores/connection-context');
  Object.assign(
    bindings['#features/connection'],
    feature('connection/hooks/use-connection-state'),
  );
  bindings['#features/agents'] = {
    ...bindings['#features/agents'],
    ...feature('agents/hooks/use-installed-agents'),
  };
  settingsData(bindings, feature);
  openedPages({ bindings, feature, load, client });
  installAppearance({ React, bindings, feature });

  return {
    ConnectionContext,
    Settings: router({ React, bindings, load, client }),
  };
}

// What the Settings list shows beside its rows.
function settingsData(bindings, feature) {
  bindings['#features/plugins'] = feature('plugins/hooks/use-plugin-entries');
  bindings['#features/notifications'] = { useDeviceNotifications: () => null };
  bindings['#features/settings'] = {
    ...feature('settings/stores/follow-up-suggestions'),
    ...feature('settings/hooks/use-projects'),
    useThemeChoice: () => ({}),
    useTextSizeChoice: () => ({}),
  };
}

// What the pages behind the rows need besides the app's own source.
function openedPages({ bindings, feature, load, client }) {
  // The app's own preference and switch. Its Android module that takes the picture is not here.
  bindings.expo = {
    ...bindings.expo,
    requireOptionalNativeModule: (name) =>
      name === 'ArgoWindowCapture' ? {} : null,
  };
  bindings['#features/screen-sight'] = {
    ...feature('screen-sight/screen-sight-preference'),
    ...feature('screen-sight/screen-sight-offered.native'),
  };

  Object.defineProperties(
    bindings['@repo/client'],
    Object.getOwnPropertyDescriptors(pageScreens(load, client)),
  );
}

function router({ React, bindings, load, client }) {
  bindings['@repo/contracts/session-route'] = load(
    client + '/../../contracts/src/sessions/session-route',
  );
  const path = React.createContext('/settings');
  bindings['@repo/kit/use-wide/use-wide'] = { useWide: () => false };
  bindings['./use-wide/use-wide'] = bindings['@repo/kit/use-wide/use-wide'];
  bindings['@repo/kit/use-shown-page'] = load(
    client + '/../../kit/src/use-shown-page',
  );
  Object.assign(bindings['expo-router'], {
    usePathname: () => React.useContext(path),
  });
  bindings['#lib/product/navigation/navigation'] = load(
    client + '/lib/product/navigation/navigation',
  );

  const { SettingsListScreen } = load(
    client + '/screens/settings/settings-list-screen',
  );

  return settingsStack({
    React,
    bindings,
    load,
    client,
    List: SettingsListScreen,
    Location: path,
  });
}
