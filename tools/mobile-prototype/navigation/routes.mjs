import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { register } from '../arena/stack/bridge.mjs';
import {
  installBackHandler,
  installIncomingURLs,
} from '../lifecycle/bridge.mjs';
import { pagePaths } from './pages.mjs';
import { events } from './root-page.mjs';

const root = 'index';

const composerPath = '/settings/composer';

const detail = 'composer/index';

// The section the phone opens on, as its drawer would: Settings, or the Sessions list.
const section = process.env.PROBE_SECTION || 'settings';

// The section's pages this prototype opens, by route name.
const paths = {
  [root]: '/' + section,
  ...pagePaths,
};

const options = {
  routeNames: Object.keys(paths),
  routeParamList: {},
  routeGetIdList: {},
};

let dispatch;

let commands;

let title;

export let linksReady;

let launchDetail = false;

export function back() {
  if (!dispatch) throw new Error('Settings not mounted');
  dispatch(commands.goBack());
}

function bindRoot({ React, bindings, load, client, List }) {
  bindings['@repo/client/size-class'] = { useWide: () => false };
  // The kit's own Screen reads its own context; the bridge's stand-in has none.
  bindings['@repo/kit/primitives/scaffolds/screen'].ScreenMenuContext ??=
    React.createContext(null);
  const { sections } = load(client + '/lib/product/navigation/sections');

  if (!Object.hasOwn(sections, section))
    throw new Error('No section ' + section);
  title = sections[section].title;

  // Settings is searched by nothing here; another section is the app's own, with its state.
  const lists =
    section === 'settings'
      ? () => ({
          settings: { list: React.createElement(List, { query: '' }) },
        })
      : load(client + '/screens/section-lists').useSectionLists;

  Object.assign(bindings['@repo/client'], {
    ...load(client + '/lib/product/navigation/sections'),
    hasLiquidGlass: false,
    useNeedsAttention: () => false,
    useSectionList: (name) => lists()[name],
  });
  Object.assign(bindings, { 'expo-haptics': {}, './screen-layout': {} });
  // The Mac renderer draws iOS's branch; the Compose window is Android's.
  const system = process.env.PROBE_COMPOSE === '1' ? 'android' : 'ios';

  bindings['react-native'].Platform.select = (table) =>
    table[system] ?? table.native ?? table.default;
}

const initial = {
  type: 'stack',
  key: section,
  routes: [{ name: root, key: root }],
  routeKeySeq: 1,
  index: 0,
  routeNames: options.routeNames,
};

function backHook(app, React, native) {
  if (process.env.PROBE_ANDROID_STATE !== '1') return () => {};

  native.BackHandler = installBackHandler();

  const file =
    app + '/node_modules/expo-router/build/fork/useBackButton.native.js';

  const hook = new Module(file);
  hook.require = (id) => {
    if (id === 'react') return React;

    if (id === 'react-native') return native;

    if (id === '../react-navigation/native') return { CommonActions: commands };
    throw new Error('Unknown Back hook dependency ' + id);
  };

  hook._compile(fs.readFileSync(file, 'utf8'), file);

  return hook.exports.useBackButton;
}

function navigationRef(stack, send) {
  return { current: { canGoBack: () => stack.index > 0, dispatchSync: send } };
}

// A route's screen: its page, under its header when the Android stack draws one.
function phoneScreen({
  React,
  header,
  stack,
  declared,
  redraw,
  options,
  page,
}) {
  return (entry, index) => {
    const first = entry.name === root;
    const shown = page(entry.name);

    // As React Navigation does: a screen pops only its own route.
    const dismiss = () => {
      if (index > 0 && stack.routes.at(-1).key === entry.key) back();
    };

    const props = {
      key: entry.key,
      activityState: 2,
      ...events(entry.name),
      name: entry.name,
      onDismissed: header && dismiss,
      // The toolbar's Back button asks React to pop, as React Navigation has it.
      nativeBackButtonDismissalEnabled: false,
      onHeaderBackButtonClicked: header && dismiss,
    };

    if (!header) return React.createElement('PhoneScreen', props, shown);

    return React.createElement(
      'PhoneScreen',
      props,
      header.page({
        route: entry,
        options: options(first),
        declared,
        back: index > 0 ? {} : undefined,
        redraw,
        children: shown,
      }),
    );
  };
}

function navigator({ React, router, page, Location, useBackButton, header }) {
  const Page = React.createContext(null);

  const reduce = reducer(router);

  function NativeStack({ screenOptions, children }) {
    const route = React.useContext(Page);

    const [stack, send] = React.useReducer(reduce, initial, (state) =>
      launchDetail ? reduce(state, commands.navigate(detail)) : state,
    );

    // Each route's own options, as its page declares them through Stack.Screen.
    const declared = React.useRef(new Map()).current;
    const [, redraw] = React.useReducer((count) => count + 1, 0);

    React.useLayoutEffect(() => {
      dispatch = send;

      return () => {
        dispatch = undefined;
      };
    }, [send]);
    useBackButton(
      React.useMemo(() => navigationRef(stack, send), [stack, send]),
    );
    const anchor = React.Children.toArray(children)[0].props;

    if (
      anchor.name !== root ||
      anchor.options.title !== title ||
      !screenOptions.freezeOnBlur
    )
      throw new Error('Unexpected section options');

    const screen = phoneScreen({
      React,
      header,
      stack,
      declared,
      redraw,
      options: (first) => ({ ...screenOptions, ...(first && anchor.options) }),
      page: (name) =>
        React.createElement(
          Location,
          { value: paths[name] },
          React.createElement(name === detail ? route : page(name)),
        ),
    });

    return React.createElement(
      'PhoneStack',
      { backMode: screenOptions.headerBackButtonDisplayMode },
      stack.routes.map(screen),
    );
  }

  return { NativeStack, Page };
}

function installStack({ React, bindings, load, app, Location }) {
  const folder = app + '/src/app/(root)/(frame)/settings/';
  bindings['@/navigation/section-root'] = load(
    app + '/src/navigation/section-root.tsx',
  );

  const { NativeStack, Page } = navigator({
    React,
    router: makeRouter(load, app),
    useBackButton: backHook(app, React, bindings['react-native']),
    header: bindings['@probe/header'],
    page: (name) => load(folder + name + '.tsx').default,
    Location,
  });

  const expo = bindings['expo-router'];
  const outer = expo.Stack;
  expo.Stack = Object.assign(
    (props) =>
      React.createElement(
        props.screenOptions?.freezeOnBlur ? NativeStack : outer,
        props,
      ),
    outer,
  );
  bindings['@/navigation/section-stack'] = load(
    app + '/src/navigation/section-stack.tsx',
  );

  const Layout = load(
    app + '/src/app/(root)/(frame)/' + section + '/_layout.tsx',
  ).default;

  return ({ route }) =>
    React.createElement(Page, { value: route }, React.createElement(Layout));
}

export function settingsStack(ctx) {
  const { React, bindings, load, client } = ctx;
  const app = path.resolve(client, '../../../apps/universal-app');
  bindRoot(ctx);
  Object.assign(bindings['expo-router'], {
    useNavigation: () => ({}),
    router: {
      navigate(href) {
        const name = Object.keys(paths).find((key) => paths[key] === href);

        if (!name || name === root || !dispatch)
          throw new Error('Unsupported route ' + href);
        console.error('source router.navigate', href);
        dispatch(commands.navigate(name));
      },
      back,
    },
  });

  bindings['expo-router'].useRouter = () => bindings['expo-router'].router;
  installLinks({ bindings, load, app, client });

  return installStack({ React, bindings, load, app, Location: ctx.Location });
}

function installLinks({ bindings, load, app, client }) {
  bindings['@repo/client/session-relaunch'] = load(
    client + '/lib/product/navigation/session-relaunch',
  );
  bindings['expo-linking'] = {
    createURL(path) {
      if (path !== '/') throw new Error('unsupported link root');

      return 'argo:///';
    },
  };
  const { redirectSystemPath } = load(app + '/src/app/+native-intent.ts');

  function routeURL(url, initial) {
    console.error('source Linking.js ' + (initial ? 'initial' : 'url'), url);

    if (url !== 'argo:///settings/composer')
      throw new Error('unsupported link');

    const href = redirectSystemPath({
      path: new URL(url).pathname,
      initial,
    });

    console.error('source redirectSystemPath', href);

    if (initial) {
      if (href !== composerPath) throw new Error('Unsupported initial route');
      launchDetail = true;
    } else bindings['expo-router'].router.navigate(href);
  }

  const linking = installIncomingURLs(({ url }) => routeURL(url, false));
  bindings['react-native'].Linking = linking;
  linksReady = linking.getInitialURL().then((url) => {
    if (url) routeURL(url, true);
  });
}

export function drawPages({ children, backMode }, lines, visit) {
  const stack = {};
  register(stack, children);
  lines.unshift([
    'pages',
    JSON.stringify({ tags: stack.stack, ...stack.screenProps, backMode }),
  ]);

  if (children.length > 1) lines.push(['back', 'Back']);

  for (const child of children.at(-1).children) visit(child);
}

function reducer(router) {
  return (state, action) => {
    const result = router.getStateForAction(state, action, options);

    if (!result.state) throw new Error('Unhandled navigation ' + action.type);
    console.error(
      'source StackRouter',
      action.type,
      result.state.routes.map((r) => r.name).join('>'),
    );

    return result.state;
  };
}

function makeRouter(load, app) {
  const base =
    app + '/node_modules/expo-router/build/react-navigation/routers/';

  const { StackRouter } = load(base + 'StackRouter.js');
  commands = load(base + 'CommonActions.js');

  return StackRouter({ initialRouteName: root });
}
