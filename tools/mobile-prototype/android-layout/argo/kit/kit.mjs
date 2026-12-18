import fs from 'node:fs';
import path from 'node:path';
import { installHeader } from './header.mjs';
import { hostModule } from './host-module.mjs';
import { hole, loading, reactNative, strict } from './hosts.mjs';
import { legendList } from './legend-list.mjs';
import { materialColors } from './palette.mjs';
import { platformFile, resolver } from './resolve.mjs';
import { ObservableState, onStateWrite } from './shared-state.mjs';
import { stillPackages } from './still.mjs';
import { compiledStyles } from './styles.mjs';
import { svgPackage } from './svg.mjs';

/*
 * Runs Argo's Android field components and Expo UI's Compose JS as written.
 * Uniwind is the app's own: its runtime source, and the stylesheet its compiler
 * builds from the app's CSS. Host substitutes: Metro's platform file choice and
 * the React Native names in hosts.mjs. Unknown imports stop the run.
 */

// Pure JavaScript packages run as published, found from the package named.
const published = {
  clsx: 'kit',
  'tailwind-merge': 'kit',
  'class-variance-authority': 'kit',
  'lru-cache': 'kit',
  marked: 'kit',
  prismjs: 'kit',
  zod: 'contracts',
};

// Uniwind's own dependency, found from Uniwind.
const styled = new Set(['culori']);

// No peer draws these. Rendered code that calls one stops the run.
const undrawn = new Set([
  'react-native-reanimated',
  'react-native-worklets',
  'expo-symbols',
  'expo-image',
  'expo-audio',
  'expo-clipboard',
  'expo-haptics',
  'expo-video',
  'react-native-gesture-handler',
  'burnt',
  '@legendapp/list/reanimated',
  '@gorhom/portal',
  '@shopify/react-native-skia',
  'victory-native',
  'react-native-keyboard-controller',
]);

/*
 * Argo's own skeleton view, only as the plain container it is once its content has loaded. The
 * placeholders it draws while loading are missing here.
 */
const skeleton =
  (React) =>
  ({ loading, animation: _, color: __, children, ...props }) => {
    if (loading) console.error('missing ArgoSkeleton placeholders');

    return React.createElement('View', props, children);
  };

const expoModule = (React, hooks) =>
  strict('expo', {
    // Only Expo UI's views have a peer; another one stops at Fabric.
    requireNativeView: (module, name) =>
      module === 'ArgoSkeleton' ? skeleton(React) : module + ':' + name,
    installOnUIRuntime() {},
    requireNativeModule(name) {
      if (name !== 'ExpoUI') throw new Error('Unknown module ' + name);

      return strict('ExpoUI module', {
        isDynamicColorAvailable: false,
        SwitchDefaultIconSize: 16,
        ToggleButtonIconSpacing: 8,
        ToggleButtonIconSize: 18,
        getMaterialColors: materialColors,
        ObservableState,
      });
    },
    get useReleasingSharedObject() {
      return hooks('useReleasingSharedObject');
    },
    get useReleasingSharedObjectWithLifecycle() {
      return hooks('useReleasingSharedObjectWithLifecycle');
    },
  });

// React Navigation's own light and dark themes, which the app's navigation theme extends.
function themes(navigation, platform) {
  const bindings = { 'react-native': { Platform: platform } };

  const theme = (name) =>
    hostModule(navigation + '/native/theming/' + name + '.js', bindings)[name];

  return { DefaultTheme: theme('DefaultTheme'), DarkTheme: theme('DarkTheme') };
}

function hostModules({
  React,
  jsx,
  header,
  navigation,
  hooks,
  list,
  svgFolder,
  ...native
}) {
  const reactNativeModule = reactNative({ React, jsx, ...native });

  const svg = svgPackage({
    React,
    native: reactNativeModule,
    folder: svgFolder,
  });

  return {
    get '@legendapp/list/react-native'() {
      return legendList(list, { React, native: reactNativeModule });
    },
    get 'react-native-svg'() {
      return svg();
    },
    // The Screen reads these to learn that a stack stands above it.
    'expo-router/react-navigation': strict('expo-router/react-navigation', {
      NavigationContext: React.createContext({}),
      HeaderHeightContext: React.createContext(undefined),
      ...themes(navigation, reactNativeModule.Platform),
    }),
    'expo-router': strict('expo-router', {
      Stack: {
        Screen: (props) => header().StackScreen(props),
        SearchBar: (props) => header().SearchBar(props),
      },
      useRouter: () => ({}),
    }),
    react: React,
    'react/jsx-runtime': jsx,
    'react-native': reactNativeModule,
    // The system bars' insets, which the window sends Android's views as well.
    'react-native-safe-area-context': strict('react-native-safe-area-context', {
      useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
    }),
    'react-native/Libraries/Components/TextInput/TextInputState':
      reactNativeModule.TextInputState,
    expo: expoModule(React, hooks),
  };
}

// The prototype's own page of kit components, shown in place of the app's.
const viewsPage = path.resolve(import.meta.dirname, '../views-page.tsx');

const asset = (file) => ({ uri: 'file://' + fs.realpathSync(file) });

// Uniwind's runtime, given the stylesheet as the app's bundle gives it at start.
function uniwindRuntime(source, load) {
  const app = source + '/apps/universal-app';

  const root = path.dirname(
    load.resolve('uniwind/package.json', { paths: [app] }),
  );

  let module;
  let components;
  let views;

  return {
    root,
    // Uniwind's Metro resolver gives app code these in place of React Native's own.
    components(parent, original) {
      this.load(parent, original);
      components ??= evaluate(
        root + '/src/components/index.ts',
        parent,
        original,
      );

      return components;
    },
    // Uniwind's Metro resolver gives an app file Uniwind's View in place of React Native's own.
    view(base, parent, original) {
      views ??= { ...base, View: this.components(parent, original).View };

      return views;
    },
    load(parent, original) {
      if (module) return module;
      module = evaluate(root + '/src/index.ts', parent, original);
      const styles = compiledStyles(source, 'android');
      const { sheet, themes, fingerprint } = original(styles, parent, false);

      module.Uniwind.__reinit(sheet, themes, fingerprint);
      console.error('source Uniwind stylesheet', fingerprint.slice(0, 12));

      return module;
    },
  };
}

// A module that is not a source file of the kit, or null.
function packaged(
  id,
  { fixed, uniwind, still, source, load, parent, original },
) {
  if (id === 'react-native' && !parent.filename.startsWith(uniwind.root))
    return uniwind.components(parent, original);

  if (Object.hasOwn(fixed, id)) return fixed[id];

  if (id === 'uniwind') return uniwind.load(parent, original);

  if (styled.has(id))
    return original(load.resolve(id, { paths: [uniwind.root] }), parent, false);

  // Metro serves an asset by URL; the host gives the peer the file itself.
  if (id.startsWith('@expo/material-symbols/'))
    return asset(load.resolve(id, { paths: [source + '/packages/kit'] }));

  // Expo UI asks whether the app has worklets, and does without them.
  if (id === 'react-native-worklets' && parent.filename.includes('/@expo/ui/'))
    throw new Error('Not installed');

  const [library] = id.split('/');

  if (Object.hasOwn(published, library))
    return original(
      load.resolve(id, { paths: [source + '/packages/' + published[library]] }),
      parent,
      false,
    );

  /*
   * Reanimated animates the View its own import gives it, which Uniwind's Metro resolver makes
   * Uniwind's: that is how an animated view takes a className.
   */
  if (id === 'react-native-reanimated')
    still[id].default.View ??= uniwind.components(parent, original).View;

  return undrawn.has(id) || id.startsWith('expo-symbols/')
    ? hole(id, still[id])
    : null;
}

function evaluate(file, parent, original) {
  if (!/\.(tsx?|json)$/.test(file)) return asset(file);

  loading.depth += 1;

  try {
    return original(file, parent, false);
  } finally {
    loading.depth -= 1;
  }
}

// Where the app's sources and its libraries are, and how a kit import resolves among them.
function sources({ workspace, source, load }) {
  const kit = source + '/packages/kit/src';
  const contracts = source + '/packages/contracts/src';
  const app = source + '/apps/universal-app';

  const expoUi = fs.realpathSync(
    workspace + '/packages/kit/node_modules/@expo/ui/src',
  );

  const exported = load(source + '/packages/contracts/package.json').exports;

  return {
    kit,
    contracts,
    expoUi,
    app,
    client: source + '/packages/client',
    // The app's navigation theme is the one app file loaded here: it reads Uniwind's variables.
    theme: app + '/src/lib/theme.ts',
    navigation:
      path.dirname(load.resolve('expo-router/package.json', { paths: [app] })) +
      '/build/react-navigation',
    hooks:
      path.dirname(
        load.resolve('expo-modules-core/package.json', {
          paths: [fs.realpathSync(app + '/node_modules/expo')],
        }),
      ) + '/src/hooks/',
    resolve: resolver({ kit, expoUi, contracts, exported }),
  };
}

/*
 * The kit's packages for an app file that imports one itself, or null. Uniwind's own modules go
 * to the app through its bindings.
 */
const appPackages = (context) => (id, parent, original) =>
  Object.hasOwn(context.fixed, id) || undrawn.has(id)
    ? packaged(id, { ...context, parent, original })
    : null;

// The kit's loader: a host module, a packaged one, or a source file compiled for Android.
function loader({ fixed, uniwind, still, source, load, resolve }) {
  return (id, parent, original) => {
    const context = { fixed, uniwind, still, source, load, parent, original };
    const module = packaged(id, context);

    if (module) return module;
    const base = resolve(id, parent.filename);
    const file = base && platformFile(base);

    if (!file)
      throw new Error('Missing kit import ' + id + ' in ' + parent.filename);

    return evaluate(file, parent, original);
  };
}

function kitModules(options, at, header) {
  const paths = [options.source + '/packages/kit'];
  const { load } = options;

  return hostModules({
    navigation: at.navigation,
    list: path.dirname(load.resolve('@legendapp/list/react-native', { paths })),
    svgFolder: path.dirname(
      load.resolve('react-native-svg/package.json', { paths }),
    ),
    header,
    hooks: (name) => load(at.hooks + name + '.ts')[name],
    ...options,
  });
}

export function installKit(options) {
  const { React, jsx, source, load } = options;
  const at = sources(options);
  const uniwind = uniwindRuntime(source, load);

  onStateWrite(options.show);

  let header;

  const fixed = kitModules(options, at, () => header);

  const still = stillPackages({ React, View: fixed['react-native'].View });

  const roots = [
    at.kit + '/',
    at.expoUi + '/',
    at.contracts + '/kit-symbols/',
    uniwind.root + '/src/',
    at.theme,
    viewsPage,
  ];

  header = installHeader({
    show: options.show,
    React,
    jsx,
    load,
    app: at.app,
    native: fixed['react-native'],
    useTheme: () => load(at.theme).useNavigationTheme(),
  });

  return {
    list: at.kit + '/primitives/lists/list/list-native-grouped.android.tsx',
    entry: at.kit + '/primitives/fields/field-group/field-group.android.tsx',
    primitives: at.kit + '/primitives/',
    page:
      process.env.PROBE_PAGE === 'views'
        ? () => load(viewsPage).ViewsPage
        : null,
    header,
    owns: (file) => roots.some((root) => file.startsWith(root)),
    native: (id, base, { parent, original }) =>
      id === 'react-native' &&
      [at.app, at.client].some((root) =>
        parent.filename.startsWith(root + '/src/'),
      )
        ? uniwind.view(base, parent, original)
        : null,
    package: appPackages({ fixed, uniwind, still, source, load }),
    load: loader({ fixed, uniwind, still, source, load, resolve: at.resolve }),
  };
}
