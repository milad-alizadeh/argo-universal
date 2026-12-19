import path from 'node:path';
import { hostModule } from './host-module.mjs';

// The props of an SVG view never reach Android as handlers or refs.
const codegenNativeComponent = (name) => name;

const absent = new Proxy(
  {},
  {
    get(_, key) {
      throw new Error('No native SVG module for ' + String(key));
    },
  },
);

/*
 * react-native-svg as published, over its own Android views. Host substitutes: the native
 * component names. Its CSS and XML parsers, its native measuring and Android's bitmaps are not here.
 */
export function svgPackage({ React, native, folder }) {
  let module;

  return () => {
    module ??= hostModule(path.join(folder, 'lib/commonjs/index.js'), {
      react: React,
      'react-native': {
        ...native,
        codegenNativeComponent,
        findNodeHandle: (node) => node?.tag ?? null,
        Image: { ...native.Image, resolveAssetSource: () => null },
        TurboModuleRegistry: { get: () => null, getEnforcing: () => absent },
        Touchable: { Mixin: {} },
      },
      '@react-native/assets-registry/registry': {},
    });

    return module;
  };
}
