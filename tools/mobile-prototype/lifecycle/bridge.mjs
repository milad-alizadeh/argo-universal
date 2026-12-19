import { createRequire } from 'node:module';
import path from 'node:path';
import { linkingModules } from './linking.mjs';

const requireCompiled = createRequire(import.meta.url);

let events, appState, emitter;

export function deviceModules() {
  installState();

  return { emitter: events, execute };
}

export function nativeEmitter() {
  installState();

  return emitter;
}

let warnings = 0;

const android = process.env.PROBE_ANDROID_STATE === '1';

let focused = true;

function observeFocus() {
  for (const kind of ['focus', 'blur'])
    appState.addEventListener(kind, () => {
      focused = kind === 'focus';
      console.error('source AppState.js', kind);
    });
}

export function installState() {
  if (appState) return appState;
  const initialAppState = process.env.PROBE_INITIAL_STATE;

  if (initialAppState !== 'active')
    throw new Error('Missing native launch state');

  const modules = new Map(
    Object.entries({
      Platform: { OS: android ? 'android' : 'ios' },
      NativeAppState: {
        getConstants: () => ({ initialAppState }),
        getCurrentAppState: (reply) => reply({ app_state: initialAppState }),
        addListener() {},
        removeListeners() {},
      },
      logError: console.error,
      invariant: (ok, message) => {
        if (!ok) throw new Error(message);
      },
      Systrace: { trace: (_, run) => run(), beginEvent() {}, endEvent() {} },
    }),
  );

  for (const name of [
    'EventEmitter',
    'RCTDeviceEventEmitter',
    'NativeEventEmitter',
    'AppState',
  ])
    modules.set(name, execute(name, modules));

  emitter = modules.get('NativeEventEmitter');
  events = modules.get('RCTDeviceEventEmitter');
  appState = modules.get('AppState');

  if (android) observeFocus();
  else
    appState.addEventListener('memoryWarning', () => {
      console.error('source AppState.js memoryWarning', ++warnings);
    });

  return appState;
}

export function installWindowTheme(React, native) {
  const modules = new Map([
    ['react', React],
    ['NativeEventEmitter', nativeEmitter()],
    ['NativeAppearance', { default: native }],
  ]);

  modules.set('EventEmitter', execute('EventEmitter', modules));
  const Appearance = execute('Appearance', modules, true);
  modules.set('Appearance', Appearance);

  return {
    Appearance,
    useColorScheme: execute('useColorScheme', modules),
    changed(colorScheme) {
      events.emit('appearanceChanged', { colorScheme });
    },
  };
}

export function installIncomingURLs(listener) {
  const modules = linkingModules(android, nativeEmitter());
  const linking = execute('Linking', modules);
  linking.addEventListener('url', listener);

  return linking;
}

export function receiveURL(line) {
  events.emit('url', { url: line.slice('incomingURL '.length) });
}

function execute(name, modules, named = false) {
  const load = requireCompiled(path.resolve('.local/lifecycle', name + '.cjs'));
  const exports = {};
  load((id) => {
    const key = id.split('/').at(-1);

    if (!modules.has(key))
      throw new Error('Unknown lifecycle dependency ' + id);

    return modules.get(key);
  }, exports);

  return named ? exports : exports.default;
}

let opaque = false;

export function installTransparency(noop) {
  const target = {
    announceForAccessibility: noop,
    isReduceTransparencyEnabled: async () => false,
    addEventListener: () => ({ remove: noop }),
  };

  if (process.env.GLASS_SCENE !== '1') return target;
  installState();
  info = accessibility();
  info.addEventListener('reduceTransparencyChanged', (value) => {
    console.error(
      'source AccessibilityInfo.js reduceTransparencyChanged',
      value,
    );
  });
  target.isReduceTransparencyEnabled = info.isReduceTransparencyEnabled;
  target.addEventListener = info.addEventListener;

  return target;
}

export async function receiveTransparency(line) {
  const [, value, changed] = line.split(' ');
  opaque = value === 'true';

  if ((await info.isReduceTransparencyEnabled()) !== opaque)
    throw new Error('Invalid transparency snapshot');

  if (changed === '1') events.emit('reduceTransparencyChanged', opaque);
  else process.stdout.write('suppressed\nend\n');
}

let motion = android && process.env.PROBE_INITIAL_MOTION === 'true';

let observed = motion;

let info;

export function installAnnouncements() {
  return accessibility().announceForAccessibility;
}

export function installMotion(target) {
  info = accessibility(android);

  if (android)
    void info
      .isReduceMotionEnabled()
      .then((value) => console.error('source initial motion', value));
  info.addEventListener('reduceMotionChanged', (value) => {
    observed = value;
    console.error('source AccessibilityInfo.js reduceMotionChanged', value);
  });
  target.isReduceMotionEnabled = info.isReduceMotionEnabled;
  target.addEventListener = info.addEventListener;
}

export async function receiveMotion(line) {
  const [, value, changed] = line.split(' ');
  motion = value === 'true';

  if (changed === '1')
    events.emit(
      android ? 'reduceMotionDidChange' : 'reduceMotionChanged',
      motion,
    );

  if (observed !== motion || (await info.isReduceMotionEnabled()) !== motion)
    throw new Error('Reduce Motion callback mismatch');
  process.stdout.write('motion\t' + value + '\t' + changed + '\nend\n');
}

function accessibility(useAndroid = false) {
  const modules = new Map(
    Object.entries({
      Platform: { OS: useAndroid ? 'android' : 'ios' },
      RCTDeviceEventEmitter: events,
      RendererProxy: {},
      legacySendAccessibilityEvent: null,
      NativeAccessibilityInfo: useAndroid
        ? { isReduceMotionEnabled: (resolve) => resolve(motion) }
        : null,
      NativeAccessibilityManager: {
        getCurrentReduceTransparencyState(resolve) {
          resolve(opaque);
        },
        getCurrentReduceMotionState(resolve) {
          resolve(motion);
        },
        announceForAccessibility(text) {
          console.error(
            'source AccessibilityInfo.js announcement',
            JSON.stringify(text),
          );
        },
      },
    }),
  );

  return execute('AccessibilityInfo', modules);
}

let barrier;

let connected = false;

export function trackConnection(session) {
  connected = Boolean(session);

  return () => {
    connected = false;
  };
}

export function confirmConnection(active) {
  if (!barrier || barrier.active !== active) return;
  barrier.done();
  barrier = undefined;
}

function waitForConnection(active) {
  if (!connected) return;

  return new Promise((done) => {
    if (barrier) throw new Error('Concurrent lifecycle request');
    barrier = { active, done };
  });
}

function memoryWarning(serial) {
  const before = appState.currentState;
  events.emit('memoryWarning');

  if (warnings !== Number(serial) || appState.currentState !== before)
    throw new Error('Invalid memory warning dispatch');
  process.stdout.write('warning\t' + warnings + '\t' + before + '\nend\n');
}

export async function changeState(line, frame) {
  const [, ...states] = line.split(' ');

  if (states[0] === 'memoryWarning') return memoryWarning(states[1]);

  const change = states.find((s) => s === 'background' || s === 'active');
  const settled = change && waitForConnection(change === 'active');

  for (const state of states) {
    if (state.startsWith('motion='))
      await receiveMotion('motionEvent ' + state.slice(7) + ' 1');
    else dispatchState(state);
  }

  await settled;

  if (change === 'active') frame();
  const focus = android ? (focused ? '\tfocus' : '\tblur') : '';
  process.stdout.write(
    'lifecycle\t' + appState.currentState + focus + '\nend\n',
  );
}

function dispatchState(state) {
  if (state === 'focus' || state === 'blur') {
    const before = appState.currentState;
    events.emit('appStateFocusChange', state === 'focus');

    if (focused !== (state === 'focus') || before !== appState.currentState)
      throw new Error('Invalid Android focus callback');

    return;
  }

  events.emit('appStateDidChange', { app_state: state });

  if (appState.currentState !== state) throw new Error('Invalid JS AppState');
  console.error('source AppState.js', appState.currentState);
}

export function keyboardFrames(batch) {
  if (
    android
      ? process.env.PROBE_ANDROID_IME !== '1'
      : process.env.PROBE_KEYBOARD_FRAMES !== '1'
  )
    throw new Error('Keyboard replay unavailable');

  for (const [name, payload] of batch) {
    events.emit(name, payload);
    console.error(
      android ? 'source Android Keyboard.js' : 'source RCTKeyboardObserver',
      name,
      JSON.stringify(payload),
    );
  }
}

let backHandler;

export function installBackHandler() {
  if (!android) throw new Error('Android Back unavailable');

  if (backHandler) return backHandler;
  installState();

  const modules = new Map([
    ['RCTDeviceEventEmitter', events],
    [
      'NativeDeviceEventManager',
      {
        invokeDefaultBackPressHandler() {
          process.stdout.write('defaultBack\nend\n');
        },
      },
    ],
  ]);

  for (const name of [
    'PlatformObjects',
    'EventInternals',
    'Event',
    'HardwareBackPressEvent',
  ])
    modules.set(name, execute(name, modules, true));
  backHandler = execute('BackHandler.android', modules);

  return backHandler;
}

export function receiveBack(timeStamp) {
  if (
    !backHandler ||
    !focused ||
    appState.currentState !== 'active' ||
    !Number.isFinite(timeStamp)
  )
    throw new Error('Invalid Back event');
  console.error('source BackHandler.android', timeStamp);
  events.emit('hardwareBackPress', { timeStamp });
}
