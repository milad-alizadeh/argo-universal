import path from 'node:path';
import { command } from './commands.mjs';
import { hostModule } from './host-module.mjs';

const unsupported = (name) => () => {
  throw new Error('No peer draws ' + name);
};

// A function compares by its source: a Screen declares new closures at every render.
const signature = (options) =>
  JSON.stringify(options, (_, value) =>
    typeof value === 'function' ? String(value) : value,
  );

// What the two published modules import from React Native.
function nativeSubset(native) {
  return {
    Platform: native.Platform,
    StyleSheet: {
      create: (styles) => styles,
      flatten: native.StyleSheet.flatten,
    },
    View: 'View',
    Image: native.Image,
    I18nManager: native.I18nManager,
  };
}

// The search field's commands, as its Codegen component names them.
const searchCommands = (show) =>
  Object.fromEntries(
    [
      'blur',
      'focus',
      'clearText',
      'toggleCancelButton',
      'setText',
      'cancelSearch',
    ].map((name) => [name, command(name, show)]),
  );

// React Native Screens' search field, which its header hands Android's toolbar.
function searchBar({ React, show, folder, reactNative }) {
  return hostModule(folder + 'SearchBar.js', {
    react: React,
    'react-native': reactNative,
    '../fabric/SearchBarNativeComponent': {
      __esModule: true,
      default: 'RNSSearchBar',
      Commands: searchCommands(show),
    },
  }).default;
}

// React Native Screens' header component and React Navigation's header hook, as published.
function published({ jsx, load, app, native, useTheme, React, show }) {
  const find = (name) =>
    path.dirname(load.resolve(name + '/package.json', { paths: [app] }));

  const navigation = find('expo-router') + '/build/react-navigation';

  const reactNative = nativeSubset(native);

  const folder = find('react-native-screens') + '/lib/commonjs/components/';

  const screens = hostModule(folder + 'ScreenStackHeaderConfig.js', {
    react: React,
    'react-native': reactNative,
    '../fabric/ScreenStackHeaderConfigNativeComponent': {
      __esModule: true,
      default: 'RNSScreenStackHeaderConfig',
    },
    '../fabric/ScreenStackHeaderSubviewNativeComponent': {
      __esModule: true,
      default: 'RNSScreenStackHeaderSubview',
    },
  });

  const title = hostModule(
    navigation + '/elements/Header/getHeaderTitle.js',
    {},
  );

  const { useHeaderConfigProps } = hostModule(
    navigation + '/native-stack/views/useHeaderConfigProps.js',
    {
      'react/jsx-runtime': jsx,
      'expo-glass-effect': { isLiquidGlassAvailable: () => false },
      'react-native': reactNative,
      'react-native-screens': {
        ...screens,
        SearchBar: searchBar({ React, show, folder, reactNative }),
        isSearchBarAvailableForCurrentPlatform: true,
      },
      '../../elements': {
        getHeaderTitle: title.getHeaderTitle,
        HeaderTitle: unsupported('React Navigation HeaderTitle'),
      },
      '../../native': { useLocale: () => ({ direction: 'ltr' }), useTheme },
      // Fonts load through Expo's font module on a device; the names pass through here.
      './FontProcessor': { processFonts: (fonts) => fonts },
    },
  );

  return { screens, useHeaderConfigProps };
}

/*
 * The stack header as the app's own libraries build it: React Navigation's header hook turns a
 * route's options into React Native Screens' header props and subviews, and React Native Screens'
 * own component renders them. The host supplies the native component names and the theme.
 */
export function installHeader(host) {
  const { React } = host;
  const { screens, useHeaderConfigProps } = published(host);

  const Declare = React.createContext(null);

  function Header({ options, route, back }) {
    const props = useHeaderConfigProps({ ...options, headerBack: back, route });

    return React.createElement(screens.ScreenStackHeaderConfig, props);
  }

  // Expo Router's own hook behind what a page declares: it gives the route its options.
  function useCompositionOption(options) {
    const declare = React.useContext(Declare);

    React.useLayoutEffect(() => declare?.(options));
  }

  const { StackSearchBar } = hostModule(
    path.dirname(
      host.load.resolve('expo-router/package.json', { paths: [host.app] }),
    ) + '/build/layouts/stack-utils/StackSearchBar.js',
    {
      react: React,
      '../../fork/native-stack/composition-options': { useCompositionOption },
    },
  );

  return {
    StackScreen({ options }) {
      useCompositionOption(options);

      return null;
    },
    SearchBar: StackSearchBar,
    // A route's page under the options it declares, with its header first, as the native stack has it.
    page({ route, options, declared, back, redraw, children }) {
      const declare = (next) => {
        const merged = { ...declared.get(route.key), ...next };

        const changed =
          signature(merged) !== signature(declared.get(route.key));

        declared.set(route.key, merged);

        if (changed) redraw();
      };

      return [
        React.createElement(Header, {
          key: 'header',
          options: { ...options, ...declared.get(route.key) },
          route,
          back,
        }),
        React.createElement(Declare, { key: 'page', value: declare }, children),
      ];
    },
  };
}
