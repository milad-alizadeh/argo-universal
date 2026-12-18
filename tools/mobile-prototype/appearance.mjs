import { installWindowTheme } from './lifecycle/bridge.mjs';

let system = process.env.PROBE_INITIAL_SCHEME ?? 'light';

let windowTheme;

let effective = system;

function nativeAppearance() {
  return {
    addListener(name) {
      if (name !== 'appearanceChanged')
        throw new Error('Unknown appearance listener');
    },
    removeListeners() {},
    getColorScheme() {
      return effective;
    },
    setColorScheme(value) {
      effective = value === 'auto' ? system : value;
      process.stdout.write('styleRequest\t' + value + '\nend\n');
    },
  };
}

export function receiveAppearance(line) {
  const [, source, actual, changed] = line.split(' ');

  if (source !== 'override') system = source;

  if (actual !== (choice === 'system' ? system : choice))
    throw new Error('Native appearance mismatch');
  effective = actual;

  if (changed === 'true') windowTheme.changed(actual);

  if (windowTheme.Appearance.getColorScheme() !== actual)
    throw new Error('RN appearance cache mismatch');

  if (process.env.ARENA_LAYOUT && changed === 'true') return true;

  if (source !== 'override' && changed === 'false')
    process.stdout.write('suppressed\nend\n');
}

const subscribers = new Set();

let choice = 'system';

export function appearanceRow(lines) {
  if (!process.env.PROBE_APPEARANCE || !windowTheme) return;
  const kind = lines[0]?.[0];
  // A stack: the Mac renderer's pages, or React Native Screens' own in the Android window.
  const stack = kind === 'pages' || kind === 'androidStack';

  if (stack) lines.push(['appearance', choice]);

  if (stack || kind === 'layout')
    lines.push(['colorScheme', windowTheme.Appearance.getColorScheme()]);
}

export function installAppearance({ React, bindings, feature }) {
  if (!process.env.PROBE_APPEARANCE) return;
  delete bindings['./settings-list-theme'];
  bindWindow(React, bindings);
  const hooks = feature('settings/hooks/use-theme-choice');
  Object.assign(
    bindings['#features/settings'],
    hooks,
    feature('settings/stores/theme-choice'),
    feature('settings/stores/text-size'),
  );
  bindings['@repo/client'].useRestoredThemeChoice =
    hooks.useRestoredThemeChoice;
}

function subscribe(fn) {
  subscribers.add(fn);

  return () => subscribers.delete(fn);
}

export function installGuestAppearance(React, bindings) {
  windowTheme = installWindowTheme(React, nativeAppearance());
  const { Appearance, useColorScheme } = windowTheme;
  Appearance.addChangeListener(({ colorScheme }) =>
    console.error('source Appearance.js change', colorScheme),
  );
  Object.assign(bindings['react-native'], { Appearance, useColorScheme });
}

function bindWindow(React, bindings) {
  installGuestAppearance(React, bindings);
  const { Appearance, useColorScheme } = windowTheme;
  const { uniwind } = bindings;
  uniwind.Uniwind.setTheme = (value) => {
    if (!['system', 'light', 'dark'].includes(value))
      throw new Error('Unsupported theme');
    choice = value;
    Appearance.setColorScheme(value === 'system' ? 'auto' : value);
    console.error('source Uniwind adapter', choice);

    for (const notify of subscribers) notify();
  };

  uniwind.useUniwind = function useWindowTheme() {
    const value = React.useSyncExternalStore(subscribe, () => choice);

    return {
      theme: useColorScheme(),
      hasAdaptiveThemes: value === 'system',
    };
  };
}
