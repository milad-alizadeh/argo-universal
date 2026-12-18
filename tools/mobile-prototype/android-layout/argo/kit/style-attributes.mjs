import { nativeFiles, nativeSource } from './native-source.mjs';

let attributes;

/*
 * React Native's own table of style attributes: which keys it sends, and the function that
 * turns each one's JavaScript value into what Android takes. Loaded on first use.
 */
export function styleAttributes() {
  if (attributes) return attributes;

  attributes = nativeSource('Components/View/ReactNativeStyleAttributes.js', {
    // React Native's release default: JavaScript, not C++, reads the CSS values.
    '../../../src/private/featureflags/ReactNativeFeatureFlags': {
      enableNativeCSSParsing: () => false,
    },
  }).default;
  console.error('source style attributes', Object.keys(attributes).length);

  return attributes;
}

const scrollViews = {
  RCTScrollView: 'ScrollViewNativeComponent',
  AndroidHorizontalScrollView: 'AndroidHorizontalScrollViewNativeComponent',
};

// React Native's view configs, read without the registry that would ask Android for them.
function configReader() {
  let config;

  const source = nativeFiles(
    {
      'Libraries/NativeComponent/NativeComponentRegistry': {
        get(name, read) {
          config = read();

          return name;
        },
      },
      'Libraries/NativeComponent/ViewConfigIgnore': {
        ConditionallyIgnoredEventHandlers: () => ({}),
        DynamicallyInjectedByGestureHandler: (value) => value,
      },
      'Libraries/TurboModule/TurboModuleRegistry': { get: () => null },
    },
    {},
  );

  return {
    base: source('NativeComponent/BaseViewConfig.android.js').default,
    scroll(name) {
      source('Components/ScrollView/' + scrollViews[name] + '.js');

      return config;
    },
  };
}

let reader;

const known = new Map();

/*
 * The props React Native's own view config sends for a plain or a scroll view: a component hands
 * its view others too, such as refs. Null for a view whose component sends only its own.
 */
export function sentNames(name) {
  if (name !== 'View' && !Object.hasOwn(scrollViews, name)) return null;

  if (known.has(name)) return known.get(name);

  reader ??= configReader();

  const own = name === 'View' ? {} : reader.scroll(name).validAttributes;

  const names = new Set([
    'onLayout',
    ...Object.keys(reader.base.validAttributes),
    ...Object.keys(own),
  ]);

  known.set(name, names);

  return names;
}
