import { androidColor } from './colors.mjs';
import { command } from './commands.mjs';
import { nativeSource } from './native-source.mjs';

const esModule = (values) => ({ __esModule: true, ...values });

const flatten = (style) =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flatten))
    : (style ?? {});

const styleSheet = (StyleSheet) =>
  esModule({
    default: { ...StyleSheet, compose: (a, b) => (a && b ? [a, b] : a || b) },
  });

// One binding under the path of every folder depth that imports it.
const everywhere = (file, module) =>
  Object.fromEntries(['../', '../../'].map((up) => [up + file, module]));

/*
 * What React Native's press handling and components import from the native side. The flags hold
 * React Native's release defaults; the Mac plays no touch sound.
 */
function nativeSide({ React, jsx, StyleSheet }) {
  return {
    react: React,
    'react/jsx-runtime': jsx,
    ...everywhere('StyleSheet/flattenStyle', esModule({ default: flatten })),
    ...everywhere('StyleSheet/StyleSheet', styleSheet(StyleSheet)),
    ...everywhere(
      'StyleSheet/processColor',
      esModule({
        default: (value) => (value == null ? value : androidColor(value)),
      }),
    ),
    ...everywhere('Pressability/PressabilityDebug', {
      isEnabled: () => false,
      PressabilityDebugView: () => null,
    }),
    '../../src/private/featureflags/ReactNativeFeatureFlags': {
      defaultTextToOverflowHidden: () => true,
      shouldPressibilityUseW3CPointerEventsForHover: () => false,
    },
    '../Components/Sound/SoundManager': esModule({
      default: {
        playTouchSound: () =>
          console.error('source Android touch sound suppressed'),
      },
    }),
    '../ReactNative/UIManager': esModule({ default: {} }),
  };
}

/*
 * React Native's own View.js and Pressable.js, over the views React Android mounts, and what
 * its text components share with them. Its Pressability.js runs as written.
 */
export function viewComponents({ React, jsx, StyleSheet, show }) {
  const side = nativeSide({ React, jsx, StyleSheet });
  const context = nativeSource('Text/TextAncestorContext.js', side);

  const shared = {
    ...side,
    ...everywhere('Text/TextAncestorContext', context),
    './TextAncestorContext': context,
  };

  const native = {
    default: 'View',
    Commands: {
      hotspotUpdate: command('hotspotUpdate', show),
      setPressed: command('setPressed', show),
    },
  };

  const View = nativeSource('Components/View/View.js', {
    ...shared,
    './ViewNativeComponent': esModule(native),
  });

  const Pressable = nativeSource('Components/Pressable/Pressable.js', {
    ...shared,
    '../View/View': View,
    '../View/ViewNativeComponent': esModule(native),
  });

  return { shared, View: View.default, Pressable: Pressable.default };
}
