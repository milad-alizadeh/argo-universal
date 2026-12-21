import { command } from './commands.mjs';
import { nativeFiles } from './native-source.mjs';

const esModule = (values) => ({ __esModule: true, ...values });

const one = (value) => esModule({ default: value });

const quiet = { addListener: () => ({ remove() {} }) };

// The scroll views React Android mounts; a vertical one's content is a plain View, as on a device.
const scrollViews = (View) => ({
  'src/private/components/scrollview/VScrollViewNativeComponents': {
    VScrollViewNativeComponent: 'RCTScrollView',
    VScrollContentViewNativeComponent: View,
  },
  'src/private/components/scrollview/HScrollViewNativeComponents': {
    HScrollViewNativeComponent: 'AndroidHorizontalScrollView',
    HScrollContentViewNativeComponent: 'AndroidHorizontalScrollContentView',
  },
});

// A module React Native's files name but that nothing here may use.
const absent = (name) =>
  new Proxy(
    {},
    {
      get(_, key) {
        throw new Error('No native module ' + name + ' for ' + String(key));
      },
    },
  );

// Nothing native runs an animation here: with no native module, Animated runs each one in JavaScript.
const unanimated = {
  'Libraries/TurboModule/TurboModuleRegistry': {
    get: () => null,
    getEnforcing: absent,
  },
  'Libraries/EventEmitter/RCTDeviceEventEmitter': one(quiet),
  'Libraries/EventEmitter/NativeEventEmitter': one(class {}),
};

const commands = (show) =>
  Object.fromEntries(
    ['flashScrollIndicators', 'scrollTo', 'scrollToEnd', 'zoomToRect'].map(
      (name) => [name, command(name, show)],
    ),
  );

const renderer = {
  findNodeHandle: (node) => node?.tag ?? null,
  isProfilingRenderer: () => false,
};

/*
 * React Native's own Animated and ScrollView.js, over the scroll views React Android mounts. Host
 * substitutes: the native component names, the command channel, and a keyboard that never moves
 * the page, since the window's own insets do.
 */
export function scrollComponents({ React, jsx, show, shared, ...components }) {
  const { StyleSheet, Dimensions, View, Text, TextInputState } = components;

  const source = nativeFiles(
    {
      ...unanimated,
      ...scrollViews(View),
      'Libraries/Components/View/View': one(View),
      'Libraries/Text/Text': one(Text),
      'Libraries/Components/TextInput/TextInputState': TextInputState,
      'Libraries/Components/ScrollView/ScrollViewCommands': one(commands(show)),
      'Libraries/Components/Keyboard/Keyboard': one({
        ...quiet,
        metrics: () => {},
        isVisible: () => false,
      }),
      'Libraries/Interaction/FrameRateLogger': one({
        beginScroll() {},
        endScroll() {},
      }),
      'Libraries/ReactNative/RendererProxy': renderer,
      'Libraries/ReactNative/UIManager': one({}),
      'Libraries/ReactNative/FabricUIManager': {
        getFabricUIManager: () => null,
      },
      'Libraries/StyleSheet/flattenStyle':
        shared['../../StyleSheet/flattenStyle'],
      'Libraries/StyleSheet/StyleSheet': one({
        ...shared['../../StyleSheet/StyleSheet'].default,
        flatten: StyleSheet.flatten,
      }),
      'Libraries/Utilities/Dimensions': one(Dimensions),
    },
    { react: React, 'react/jsx-runtime': jsx },
  );

  const helper = source('../src/private/animated/NativeAnimatedHelper.js');

  // Every animated view asks for this after each render; nothing is ever queued for native.
  helper.default.API.flushQueue = () => {};

  return {
    Animated: source('Animated/Animated.js').default,
    ScrollView: source('Components/ScrollView/ScrollView.js').default,
    PanResponder: source('Interaction/PanResponder.js').default,
  };
}
