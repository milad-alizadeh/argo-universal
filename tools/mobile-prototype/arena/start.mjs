import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { installGuestAppearance } from '../appearance.mjs';
import { fabric } from '../fabric.mjs';
import { installSearch } from '../input/ownership.mjs';
import {
  installState,
  installBackHandler,
  installMotion,
} from '../lifecycle/bridge.mjs';
import { guest } from './guest.mjs';
import { configureHome } from './home.mjs';
import { navigation } from './navigation.mjs';
import { platform } from './platform.mjs';
import { routes } from './route.mjs';
import { initialProps, sourceVariants } from './runtime-platform.mjs';
import { configureTabs } from './tabs.mjs';

const root = process.env.ARENA_ROOT || '/Users/milad/Developer/arena-mobile';

const req = createRequire(path.join(root, 'index.js'));

const esbuild = createRequire(import.meta.url)(
  '../../../node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild',
);

process.env.NODE_ENV = 'production';

globalThis.__DEV__ = false;

globalThis.nativeFabricUIManager = fabric.fabricUIManager;

globalThis.fetch = () => {
  throw new Error('Offline host');
};

globalThis.WebSocket = undefined;

const React = req('react');

const table = new Map();

const real = new Set([
  'index',
  'src/App',
  'src/RootComponent',
  'src/config/brandedTextInstall',
  'src/components/BrandedText',
  'src/components/AppUpdateScreen',
  'src/components/AppUpdateScreen/AppUpdateButton',
  'src/screens/ForcedUpgradeScreen',
  'src/screens/ForcedUpgradeScreen/ForcedUpgrade.screen',
  'src/services/FlagOverridesService',
  'src/constants/AppConstants',
  'src/constants/storageKeys',
  'src/hooks/useHideSplashOnce',
  'src/utils/helpers/appStoreLink',
  'src/locales/strings',
]);

if (process.env.ARENA_NORMAL === '1')
  real.add('src/rootNavigation/RootNavigation');

const shim = platform(React);

if (process.env.ARENA_NORMAL === '1') {
  if (process.env.PROBE_INITIAL_STATE)
    shim['react-native'].AppState = installState();

  if (process.env.PROBE_APPEARANCE) installGuestAppearance(React, shim);
  guest(real, shim);

  if (process.env.PROBE_ANDROID_STATE === '1') {
    shim['react-native'].BackHandler = installBackHandler();
    shim['react-native'].AccessibilityInfo ??= {};
    installMotion(shim['react-native'].AccessibilityInfo);
  }

  if (process.env.PROBE_SEARCH_INPUT === '1') installSearch(React, shim);
  configureTabs(real, shim);
}

if (process.env.ARENA_NORMAL === '1')
  shim['react-native-safe-area-context'].SafeAreaInsetsContext =
    React.createContext(
      shim['react-native-safe-area-context'].initialWindowMetrics.insets,
    );

shim.locale = req('./src/locales/mobile/en-US.json');

if (process.env.ARENA_NORMAL === '1') {
  configureHome({ real, shim, req, read, React });
  routes({ real, shim, React, read });
}

function resolve(name, parent) {
  const id = name.startsWith('.')
    ? path.posix.join(path.posix.dirname(parent), name)
    : name;

  if (
    real.has(id) ||
    /^src\/contextProvider\/themeProvider\/utils\/[\w.]+$/.test(id)
  )
    return read(id);

  if (id === 'react') return React;

  if (id === 'react/jsx-runtime') return req(id);

  if (id === 'app.json' || id === 'src/locales/mobile/en-US.json')
    return req('./' + id);

  return adapter(id, parent);
}

let nav;

function adapter(id, parent) {
  if (
    id === '@react-navigation/native' ||
    id === '@react-navigation/native-stack'
  ) {
    nav ??= navigation({ root, esbuild, req, shim });

    return id.endsWith('stack') ? nav.stack : nav.navigation;
  }

  if (id === '@react-navigation/bottom-tabs') return nav.tabs;

  if (id === '@react-navigation/bottom-tabs/unstable') return nav.unstable;

  return substitute(id, parent);
}

function substitute(id, parent) {
  if (Object.hasOwn(shim, id)) {
    console.error('adapter', id);

    return shim[id];
  }

  if (/\.(png|mp4|svg)$/.test(id)) return resolveAsset(id);

  if (parent === 'src/RootComponent.tsx' && id.startsWith('src/')) {
    console.error('unmounted', id);

    return {};
  }

  throw new Error('Unsupported ' + id + ' from ' + parent);
}

function locate(id) {
  const base = path.join(root, id);

  const variants = sourceVariants(['.js', '.ts', '.tsx']);

  const file = [...variants, ...variants.map((ext) => '/index' + ext)]
    .map((s) => base + s)
    .find((f) => fs.existsSync(f));

  if (!file) throw new Error('Missing ' + id);

  return file;
}

function read(id) {
  if (table.has(id)) return table.get(id);
  const file = locate(id);
  console.error('source', path.relative(root, file));
  const module = new Module(file);
  table.set(id, module.exports);

  const { code } = esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
    loader: file.endsWith('.ts') ? 'ts' : 'tsx',
    format: 'cjs',
    target: 'node22',
    jsx: 'automatic',
    supported: { 'dynamic-import': false },
    sourcefile: file,
  });

  module.require = (name) => resolve(name, path.relative(root, file));
  module._compile(code, file);
  table.set(id, module.exports);

  return module.exports;
}

function renderer() {
  const file = path.join(
    root,
    'node_modules/react-native/Libraries/Renderer/implementations/ReactFabric-prod.js',
  );

  const module = new Module(file);

  function local(name) {
    if (name.endsWith('/ReactNativePrivateInitializeCore')) return {};

    if (name.endsWith('/ReactNativePrivateInterface')) return fabric;

    if (['react', 'scheduler'].includes(name)) return createRequire(file)(name);
    throw new Error('Renderer requires ' + name);
  }

  module.require = local;
  module._compile(fs.readFileSync(file, 'utf8'), file);

  return module.exports;
}

const fail = (error, info) => {
  console.error(info?.componentStack?.slice(0, 450));
  console.error(error);
  process.exit(1);
};

read('index');

const { name, Root } = shim['react-native'].AppRegistry;

console.error('registered', name);

renderer().render(
  React.createElement(Root, initialProps(name)),
  1,
  null,
  true,
  {
    onUncaughtError: fail,
    onCaughtError: fail,
    onRecoverableError: fail,
  },
);

function asset(id) {
  const allowed = [
    'assets/videos/ota-update-downloading.mp4',
    'assets/videos/ota-update-success.mp4',
    'assets/images/appUpdate/logo.png',
    'assets/images/staticFiles/company-logo-with-black-square.png',
    'assets/images/appUpdate/alert-circle.svg',
    'assets/images/appUpdate/arrow-up-right.svg',
  ];

  if (!allowed.includes(id)) throw new Error('Asset outside fixture');
  const file = path.join(root, id);

  if (!id.endsWith('.svg')) return file;

  return () =>
    React.createElement('View', {
      asset: file,
      style: { width: 24, height: 24 },
    });
}

function resolveAsset(id) {
  if (
    process.env.ARENA_MEDIA === '1' ||
    id === 'assets/images/staticFiles/company-logo-with-black-square.png'
  )
    return asset(id);
  console.error('omitted', id);

  return () => null;
}
