import fs from 'node:fs';
import { createRequire } from 'node:module';

const [, , rn, sdk] = process.argv;

const load = createRequire(rn + '/package.json');

const babel = load('@babel/core');

for (const path of [
  'Utilities/Dimensions',
  'Utilities/Platform.android',
  'Core/ReactNativeVersion',
  'Utilities/BackHandler.android',
  'Utilities/HardwareBackPressEvent',
  '../src/private/webapis/dom/events/Event',
  '../src/private/webapis/dom/events/internals/EventInternals',
  '../src/private/webapis/webidl/PlatformObjects',
  'AppState/AppState',
  ...(process.argv[4] === 'arena' ? [] : ['Linking/Linking']),
  'Components/TextInput/TextInputState',
  'Utilities/dismissKeyboard',
  'Components/Keyboard/Keyboard',
  ...(process.argv[4] === 'arena'
    ? [
        'Modal/Modal',
        'Components/Keyboard/KeyboardAvoidingView',
        'Components/Touchable/TouchableOpacity',
        'Animated/Easing',
        'Animated/animations/Animation',
        'Animated/animations/TimingAnimation',
        'StyleSheet/flattenStyle',
        'Pressability/Pressability',
        'Pressability/usePressability',
        'Pressability/PressabilityPerformanceEventEmitter',
        'StyleSheet/Rect',
        '../src/private/styles/composeStyles',
      ]
    : []),
  'Utilities/Appearance',
  'Utilities/useColorScheme',
  'Components/AccessibilityInfo/AccessibilityInfo',
  'EventEmitter/NativeEventEmitter',
  'EventEmitter/RCTDeviceEventEmitter',
  'vendor/emitter/EventEmitter',
]) {
  const file = rn + '/Libraries/' + path + '.js';

  const { code } = babel.transformFileSync(file, {
    babelrc: false,
    configFile: false,
    plugins: [
      'babel-plugin-syntax-hermes-parser',
      '@babel/plugin-transform-flow-strip-types',
      ...(path.endsWith('TouchableOpacity') ||
      path.endsWith('KeyboardAvoidingView') ||
      path === 'Modal/Modal'
        ? ['@babel/plugin-transform-react-jsx']
        : []),
      '@babel/plugin-transform-modules-commonjs',
    ].map((id) => load.resolve(id)),
  });

  fs.writeFileSync(
    sdk + '/' + path.split('/').at(-1) + '.cjs',
    'module.exports = (require, exports) => {\n' + code + '\n};\n',
  );
}

if (process.argv[4] === 'arena') {
  const file = rn + '/Libraries/Components/TextInput/TextInput.js';
  const source = fs.readFileSync(file, 'utf8');
  const start = source.indexOf('  const _onChange = (event:');
  const stop = source.indexOf('  const _onFocus = (event:', start);

  if (start < 0 || stop <= start)
    throw new Error('Unsupported TextInput event source');
  const handlers = source.slice(start, stop);

  const { code } = babel.transformSync(handlers, {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: [
      'babel-plugin-syntax-hermes-parser',
      '@babel/plugin-transform-flow-strip-types',
    ].map((id) => load.resolve(id)),
  });

  fs.writeFileSync(
    sdk + '/TextHandlers.cjs',
    'module.exports = (props,inputRef,setLastNativeText,setMostRecentEventCount,setLastNativeSelection,mostRecentEventCount)=>{\n' +
      code +
      '\nreturn {onChange:_onChange,onSelectionChange:_onSelectionChange};\n};',
  );
}
