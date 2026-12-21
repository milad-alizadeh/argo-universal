import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { loading } from './android-layout/argo/kit/hosts.mjs';
import {
  registeredRoot,
  installActivity,
} from './android-layout/argo/root.mjs';
import { runtimePlatform } from './arena/runtime-platform.mjs';
import './bridge-environment.mjs';
import { cameraBindings } from './camera.mjs';
import { entryCompiler } from './compile-entry.mjs';
import { connectRenderer, fabricDependency } from './fabric.mjs';
import { frame } from './frame.mjs';
import { codeInput } from './input/code.mjs';
import { installTransparency } from './lifecycle/bridge.mjs';
import {
  stopOnError,
  clientBindings,
  nativeBindings,
  rowFor,
  settingsFor,
} from './modules.mjs';
import { rootPage } from './navigation/root-page.mjs';
import { linksReady } from './navigation/routes.mjs';
import { install } from './paired.mjs';
import { fieldGroupBindings } from './picker.mjs';
import { sourceAliases } from './source-aliases.mjs';
import { sourceImports } from './source-imports.mjs';

const load = createRequire(import.meta.url);

const activity = process.env.PROBE_ARGO_ACTIVITY === '1';

const composer = process.argv.includes('--composer');

const workspace = path.resolve(import.meta.dirname, '../..');

const source = process.env.PROBE_SOURCE || workspace;

const app = source + '/apps/universal-app',
  client = source + '/packages/client/src';

const dep = (folder, name) =>
  load(workspace + '/node_modules/.pnpm/' + folder + '/node_modules/' + name);

const [React, jsx] = ['react', 'react/jsx-runtime'].map((name) =>
  dep('react@19.3.0', name),
);

const Query = dep(
  '@tanstack+react-query@5.104.1_react@19.3.0',
  '@tanstack/react-query',
);

const fabricFile = fs.realpathSync(
  app +
    '/node_modules/react-native/Libraries/Renderer/implementations/ReactFabric-prod.js',
);

const { compile, standalone } = entryCompiler(
  workspace,
  dep('esbuild@0.28.2', 'esbuild'),
);

const create = React.createElement,
  noop = () => {},
  pass = ({ children }) => children;

const query = new Query.QueryClient(),
  storage = new Map();

let theme = 'light';

const listeners = new Set();

function useNativeTheme() {
  const colorScheme = React.useSyncExternalStore(
    (f) => {
      listeners.add(f);

      return () => listeners.delete(f);
    },
    () => theme,
  );

  return { colorScheme };
}

const expoUi = workspace + '/packages/kit/node_modules/@expo/ui/src';

const aliases = sourceAliases({ app, client, source, expoUi });

const settings = settingsFor(React);

const platform = activity
  ? runtimePlatform(load)
  : { OS: 'ios', isPad: false, Version: '26' };

const StackOptions = React.createContext({});

let PairPage;

// Pairing, under the root stack's own header where a peer draws one.
function pairPage() {
  const page = load(app + '/src/app/(root)/pair.tsx').default;

  return kit ? rootPage({ React, header: kit.header, page }) : page;
}

function ScreenRoute({ name }) {
  const options = React.useContext(StackOptions);

  if (name === 'pair') {
    PairPage ??= pairPage();

    return create(PairPage, { options });
  }

  if (name === '(frame)') {
    if (kit?.page) return create(kit.page());

    const page = load(
      app + '/src/app/(root)/(frame)/settings/composer/index.tsx',
    ).default;

    return paired ? create(paired, { route: page }) : create(page);
  }

  return null;
}

const StackRoutes = ({ screenOptions = {}, children }) =>
  create(StackOptions, { value: screenOptions }, children);

const Stack = Object.assign(StackRoutes, {
  Protected: ({ guard, children }) => (guard ? children : null),
  Screen: ScreenRoute,
});

const bindings = {
  zod: load(workspace + '/packages/contracts/node_modules/zod'),
  '@tanstack/react-form': load(
    workspace + '/packages/client/node_modules/@tanstack/react-form',
  ),
  'react-native-screens/experimental': { SafeAreaView: pass },
  '@/navigation/section-stack': { useHeaderTint: noop },
  '#features/servers': {
    useAppServers: () => ({}),
    usePairServer: () => ({ state: { phase: 'idle' }, read: () => false }),
  },
  './pair-outcome': { shown: () => false },
  '@repo/kit/use-shown-page': { usePageFocused: () => true },
  '@repo/kit/primitives/content/code-scanner': {
    CodeScanner: ({ preview, notice, title, detail }) =>
      create(
        'View',
        null,
        preview,
        create('Message', { title, description: notice + ' ' + detail }),
      ),
  },
  'expo-camera': cameraBindings(React, frame, jsx),
  '@repo/kit/primitives/actions/button': { Button: 'Button' },
  '@repo/kit/primitives/content/text': { Text: 'Body' },
  '#primitives/content/text': { Text: 'Text' },
  '@repo/kit/primitives/scaffolds/pinned-footer': {
    PinnedFooter: ({ footer, children }) =>
      create('View', null, children, create('Footer', null, footer)),
  },
  '@repo/kit/primitives/status/empty-state': {
    EmptyState: ({ title, description, action }) =>
      create('View', null, create('Message', { title, description }), action),
  },
  react: React,
  'react/jsx-runtime': jsx,
  '@tanstack/react-query': Query,
  '@repo/kit/scroll-fade/suppress-resize-observer-loop-error.web': {},
  '@expo/metro-runtime': {},
  './global.css': {},
  '../../global.css': {},
  './.rnstorybook': {},
  'expo-dev-client': {},
  'expo-router': {
    Stack,
    useLocalSearchParams: () => ({}),
    Slot: () => create(route),
    useUnstableGlobalHref: () => null,
  },
  'expo-router/react-navigation': { ThemeProvider: pass, useTheme: noop },
  'expo-status-bar': { StatusBar: noop },
  'react-native': {
    Platform: platform,
    TextInput: codeInput(create),
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    StyleSheet: { absoluteFill: {} },
    AccessibilityInfo: installTransparency(noop),
  },
  'expo-glass-effect': {
    GlassView: 'Glass',
    isLiquidGlassAvailable: () => true,
  },
  '#kit/native-theme': { useNativeTheme },
  '#kit/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
  'react-native-gesture-handler': { GestureHandlerRootView: 'View' },
  'react-native-keyboard-controller': { KeyboardProvider: pass },
  uniwind: {
    Uniwind: {
      setTheme(value) {
        theme = value;

        for (const f of listeners) f();
      },
    },
    useCSSVariable: noop,
    useResolveClassNames: (x) => x,
    useUniwind: () => ({ theme: 'light' }),
    withUniwind: (x) => x,
  },
  '@/lib/dev-screen-awake': {},
  '@/lib/font-scale-watch': { watchFontScale: noop },
  '@/lib/phone-orientation': { holdPhonesInPortrait: noop },
  '@/lib/theme': { useNavigationTheme: noop },
  '@/lib/voice-glow-benchmark': { voiceGlowBenchmarkMode: noop },
  '@/lib/window-background': { useWindowBackground: noop },
  '@/navigation/phone-notifications': { useAppNotifications: () => null },
  '@/navigation/session-relaunch': {},
  './split-view-root': {},
  '#lib/product/navigation/navigation': { useNavigate: () => noop },
  '#lib/product/server-scope': { useServerScope: () => ({ id: 'scratch' }) },
  '@react-native-async-storage/async-storage': {
    getItem: async (k) => storage.get(k) ?? null,
    setItem: async (k, v) => {
      storage.set(k, v);
      console.error('scratch', Object.fromEntries(storage));
    },
  },
  '#features/agents': settings,
  './use-auto-compact': settings,
  ...nativeBindings,
};

bindings['@repo/kit/primitives/scaffolds/screen'] = {
  Screen: ({ title, children }) =>
    create('View', null, create('Text', null, title), children),
};

const original = Module._load;

let kit = null;

let imports = null;

// The renderer's two private imports, or a module of the kit in Compose mode.
const hostLoad = (id, parent, main) =>
  parent.filename === fabricFile
    ? (fabricDependency(id) ?? original(id, parent, main))
    : kit.load(id, parent, original);

let route;

// What the prototype gives for an import of the app's, or null.
function given(id, parent, main) {
  if (id === './scan-code-view' && process.env.GLASS_SCENE === '1')
    return standalone(path.join(import.meta.dirname, 'glass.mjs'));

  if (id === '@expo/ui/jetpack-compose')
    return {
      ...original(aliases[id], parent, main),
      Row: rowFor(React),
      Text: 'ComposeLabel',
    };

  if (imports && id.startsWith('#features/')) return imports.feature(id);

  // In Compose mode an app file's View is Uniwind's, as Uniwind's Metro resolver has it.
  if (Object.hasOwn(bindings, id))
    return kit?.native(id, bindings[id], { parent, original }) ?? bindings[id];

  if (Object.hasOwn(aliases, id)) return original(aliases[id], parent, main);

  if (id === 'expo-router/entry') return launch();

  return null;
}

function fromSource(id, parent, main) {
  if (id.startsWith('.') || id.startsWith(workspace + '/'))
    return original(
      imports?.neighbour(id, parent.filename) ?? id,
      parent,
      main,
    );

  const module = kit?.package(id, parent, original) ?? imports?.load(id);

  if (module) return module;

  throw new Error('Missing binding ' + id + ' in ' + parent.filename);
}

Module._load = function (id, parent, main) {
  if (parent?.filename === fabricFile || kit?.owns(parent?.filename ?? ''))
    return hostLoad(id, parent, main);

  if (
    id.startsWith('node:') ||
    !parent?.filename.startsWith(workspace + '/') ||
    (parent.filename.includes('/node_modules/') &&
      !parent.filename.includes('/@expo/ui/src/'))
  )
    return original(id, parent, main);

  return given(id, parent, main) ?? fromSource(id, parent, main);
};

if (activity) kit = installActivity(app, bindings, aliases);

// Compose mode runs the app's own modules, so a page needs no binding for what it imports.
if (kit) imports = sourceImports({ load, source, kit, bindings });

// A module may read and call a package no peer draws while it loads; what it renders may not.
Module._extensions['.tsx'] = Module._extensions['.ts'] = (module, file) => {
  loading.depth += 1;

  try {
    compile(module, file);
  } finally {
    loading.depth -= 1;
  }
};

// Resolve the grouped list before the FieldGroup barrel imports it back.
if (kit) load(kit.list);

fieldGroupBindings({ load, create, workspace: source, expoUi, bindings, pass });

bindings['@repo/client'] = clientBindings({
  React,
  load,
  create,
  Query,
  query,
  pass,
  composer,
});

const paired = process.env.PAIR_RUN
  ? install({ React, bindings, load, client, query })
  : null;

const renderer = connectRenderer(load(fabricFile));

console.error('source ReactFabric-prod.js');

function launch() {
  const layout = load(app + '/src/app/_layout.tsx').default;
  route = load(app + '/src/app/(root)/_layout.tsx').default;
  renderer.render(
    create(
      activity ? registeredRoot(layout, { app, compile, platform }) : layout,
    ),
    1,
    null,
    true,
    stopOnError,
  );

  return {};
}

const entry = path.join(app, load(app + '/package.json').main);

if (linksReady) await linksReady;

standalone(entry);
