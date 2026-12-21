import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { show } from '../../fabric.mjs';
import { installFontScale } from '../../lifecycle/device.mjs';
import { installKit } from './kit/kit.mjs';

const load = createRequire(import.meta.url);

export function registeredRoot(layout, { app, compile, platform }) {
  const file = app + '/node_modules/expo/src/launch/registerRootComponent.tsx';
  const registration = new Module(file);
  let root;

  const AppRegistry = {
    registerComponent(name, provider) {
      if (root || name !== process.env.PROBE_ACTIVITY_OPTIONS)
        throw new Error('Argo Activity and Expo registration disagree');
      root = provider();
      console.error('source Expo.registerRootComponent', name);
    },
  };

  registration.require = (id) => {
    if (id === '../Expo.fx') return {};

    if (id === 'react-native') return { Platform: platform, AppRegistry };
    throw new Error('Unknown Expo registration import ' + id);
  };

  compile(registration, file);
  registration.exports.default(layout);

  if (!root) throw new Error('Missing Expo root');

  return root;
}

export function installActivity(app, bindings, aliases) {
  Object.assign(bindings['react-native'], installFontScale());
  delete bindings['@/lib/font-scale-watch'];
  aliases['@/lib/font-scale-watch'] =
    app + '/src/lib/font-scale-watch.native.ts';

  return process.env.PROBE_COMPOSE === '1' ? composeKit(bindings) : null;
}

/*
 * The app's own Appearance, so Compose follows the scheme the app sees. It is bound after
 * the kit loads, and only when the device style is driven, so listeners wait for it here.
 */
function appAppearance(native) {
  const initial = process.env.PROBE_INITIAL_SCHEME || 'light';
  const listeners = new Set();
  let bound = false;

  function bind() {
    if (bound || !native.Appearance) return;
    bound = true;
    native.Appearance.addChangeListener((event) => {
      for (const listener of listeners) listener(event);
    });
  }

  return {
    scheme() {
      bind();

      return native.useColorScheme?.() ?? initial;
    },
    getColorScheme: () => native.Appearance?.getColorScheme() ?? initial,
    addChangeListener(listener) {
      listeners.add(listener);

      return { remove: () => listeners.delete(listener) };
    },
  };
}

// Binds the kit's Android FieldGroup, loaded on first use once .tsx compiles.
function composeKit(bindings) {
  const workspace = path.resolve(import.meta.dirname, '../../../..');

  const appearance = appAppearance(bindings['react-native']);

  const kit = installKit({
    React: bindings.react,
    jsx: bindings['react/jsx-runtime'],
    workspace,
    source: process.env.PROBE_SOURCE || workspace,
    platform: bindings['react-native'].Platform,
    scheme: () => appearance.scheme(),
    appearance,
    show,
    load,
  });

  let fields;

  Object.defineProperty(bindings, '@repo/kit/primitives/fields/field-group', {
    enumerable: true,
    get: () => (fields ??= load(kit.entry)),
  });

  realComponents(bindings, kit);
  bindings['@probe/header'] = kit.header;

  return kit;
}

// The kit's own components, in place of the bridge's stand-ins, each loaded on first use.
function realComponents(bindings, kit) {
  for (const part of [
    'scaffolds/screen',
    'status/empty-state',
    'actions/button',
    'overlays/alert',
    'content/text',
    'content/code-scanner',
    'scaffolds/pinned-footer',
  ]) {
    let module;

    Object.defineProperty(bindings, '@repo/kit/primitives/' + part, {
      enumerable: true,
      get: () => (module ??= { ...load(kit.primitives + part + '/index.ts') }),
    });
  }
}
