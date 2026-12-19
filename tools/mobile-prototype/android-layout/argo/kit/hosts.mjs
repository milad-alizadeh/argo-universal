import { androidColor } from './colors.mjs';
import { scrollComponents } from './scroll.mjs';
import { AccessibilityInfo } from './still.mjs';
import { textComponents } from './text.mjs';
import { viewComponents } from './views.mjs';

export function strict(name, values) {
  return new Proxy(values, {
    get(target, key) {
      if (typeof key === 'symbol' || key === '__esModule' || key in target)
        return target[key];
      throw new Error('Missing ' + name + ' export ' + key);
    },
  });
}

// How many kit modules are being evaluated. Zero means React is rendering.
export const loading = { depth: 0 };

/*
 * Stands in for a package no peer draws. A module may read and call it while
 * it loads; a call from rendered code stops the run, except to what `drawn` supplies.
 */
export function hole(name, drawn = {}) {
  const used = () => {
    if (!loading.depth) throw new Error('No peer draws ' + name);

    return proxy;
  };

  const proxy = new Proxy(function () {}, {
    get(_, key) {
      if (key === '__esModule') return true;

      // React asks a component for these as it renders it, and would follow the stand-in forever.
      if (key === 'defaultProps' || key === 'contextType') used();

      if (Object.hasOwn(drawn, key)) return drawn[key];

      return typeof key === 'symbol' ? undefined : proxy;
    },
    getPrototypeOf: () => proxy,
    apply: used,
    construct: used,
  });

  return proxy;
}

// The prototype's one phone window, in dp.
const window = { width: 393, height: 852, scale: 2, fontScale: 1 };

const flatten = (style) =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flatten))
    : (style ?? {});

const StyleSheet = {
  absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  hairlineWidth: 1,
  create: (styles) => styles,
  flatten,
};

const Dimensions = {
  get: () => ({ ...window }),
  addEventListener: () => ({ remove() {} }),
};

export function reactNative({ platform, scheme, appearance, ...native }) {
  const { shared, View, Pressable } = viewComponents({ StyleSheet, ...native });
  const texts = textComponents({ shared, ...native });

  const scrolls = scrollComponents({
    shared,
    StyleSheet,
    Dimensions,
    View,
    ...texts,
    ...native,
  });

  return strict('react-native', {
    ...texts,
    ...scrolls,
    AccessibilityInfo,
    Platform: {
      ...platform,
      select: (choices) => choices.android ?? choices.native ?? choices.default,
    },
    View,
    Pressable,
    // An asset is already a file URI here (kit.mjs), as a dev server gives a URL.
    Image: { resolveAssetSource: (source) => source ?? null },
    StyleSheet,
    PixelRatio: { get: () => window.scale, getFontScale: () => 1 },
    processColor: (value) => (value == null ? value : androidColor(value)),
    useColorScheme: scheme,
    Appearance: appearance,
    useWindowDimensions: () => ({ ...window }),
    Dimensions,
    I18nManager: { isRTL: false, getConstants: () => ({ isRTL: false }) },
  });
}
