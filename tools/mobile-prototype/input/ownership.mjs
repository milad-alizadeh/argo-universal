import { createRequire } from 'node:module';
import { nativeEmitter } from '../lifecycle/bridge.mjs';
import { useAndroidEvents } from './text-events.mjs';

const arena =
  process.env.PROBE_SEARCH_INPUT === '1' && process.env.ARENA_LAYOUT === '1';

const ime =
  arena &&
  process.env.PROBE_ANDROID_STATE === '1' &&
  process.env.PROBE_ANDROID_IME === '1';

const platform = { OS: ime ? 'android' : 'ios' };

const load = createRequire(import.meta.url);

let state, keyboardModule, host, code;

function execute(name, imports) {
  const exports = {};
  const base = arena ? '../arena/.local/lifecycle/' : '../.local/lifecycle/';
  load(base + name + '.cjs')((id) => {
    const key = id.split('/').at(-1);

    if (!Object.hasOwn(imports, key))
      throw new Error('Unknown keyboard module ' + id);

    return imports[key];
  }, exports);
  console.error('source keyboard module', name);

  return exports;
}

let issued = 0;

function command(action) {
  issued++;
  console.error('source keyboard command', action);
  process.stdout.write('inputCommand\t' + action + '\nend\n');
}

export function installOwnership(bindings) {
  const component = {
    Commands: {
      blur: () => command(arena ? 'blurSearch' : 'blurCode'),
      focus: () => command(arena ? 'focusSearch' : 'focusCode'),
    },
  };

  const text = execute('TextInputState', {
    Platform: { default: platform },
    RendererProxy: { findNodeHandle: (node) => node?.tag },
    AndroidTextInputNativeComponent: ime ? component : {},
    RCTSingelineTextInputNativeComponent: ime ? {} : component,
  });

  state = text.default;
  keyboardModule = execute('Keyboard', {
    Platform: platform,
    NativeEventEmitter: nativeEmitter(),
    NativeKeyboardObserver: {
      addListener(name) {
        console.error('source keyboard observer', name);
      },
      removeListeners() {},
    },
    LayoutAnimation: {},
    dismissKeyboard: execute('dismissKeyboard', { TextInputState: text }),
  }).default;
  bindings['react-native'].Keyboard = keyboardModule;
  bindings['react-native/Libraries/Components/TextInput/TextInputState'] = text;
  bindings['react-native'].TextInput.State = { ...state };
}

export function hostField({ React, keyboard, Field }) {
  return function HostedField(props) {
    const ref = keyboard.useTextInputHostRef();

    return React.createElement(
      'InputHost',
      { ref },
      React.createElement(
        keyboard.TextInputHostProvider,
        { hostRef: ref },
        React.createElement(Field, props),
      ),
    );
  };
}

export function inputInstance(type) {
  if (!state || arena) return {};

  if (type === 'InputHost')
    return {
      getNativeRef() {
        host = this;

        return this;
      },
    };

  if (type === 'Address')
    return {
      focus: () => command('focusAddress'),
      blur: () => command('blurAddress'),
    };

  return {};
}

export function installSearch(React, shim) {
  const useEvents = ime ? useAndroidEvents : () => ({});

  function TextInput({ ref, ...props }) {
    const editable = props.editable;
    const native = React.useRef(null);
    React.useImperativeHandle(ref, () => native.current, []);

    React.useLayoutEffect(() => {
      if (!editable) return;
      registerCode(native.current);

      return () => registerCode(null);
    }, [editable]);

    return React.createElement('Address', {
      ...props,
      ...useEvents(React, props, native),
      ref: native,
    });
  }

  shim['react-native'].TextInput = TextInput;
  installOwnership(shim);

  if (
    ime ||
    (process.env.PROBE_KEYBOARD_FRAMES === '1' &&
      process.env.PROBE_ANDROID_STATE !== '1')
  ) {
    shim['react-native'].KeyboardAvoidingView = execute(
      'KeyboardAvoidingView',
      {
        react: React,
        Platform: platform,
        Keyboard: keyboardModule,
        AccessibilityInfo: {},
        LayoutAnimation: {
          Types: { keyboard: 'keyboard' },
          configureNext(config) {
            console.error(
              'source pending LayoutAnimation',
              JSON.stringify(config),
            );
          },
        },
        StyleSheet: { compose: execute('composeStyles', {}).default },
        View: (props) =>
          React.createElement('View', {
            ...props,
            observeKeyboardLayout: true,
          }),
      },
    ).default;
  }
}

export function registerCode(instance) {
  if (!state) return;

  if (instance) {
    code = instance;
    state.registerInput(code);
  } else if (code) {
    state.blurInput(code);
    state.unregisterInput(code);
  }
}

export function codeFocus(active) {
  if (!state) return;

  if (!state.isTextInput(code)) throw new Error('Unregistered code field');

  if (active) state.focusInput(code);
  else state.blurInput(code);
}

function ownerName(owner) {
  if (owner === host) return 'address';

  if (owner !== code) return 'unknown';

  return arena ? 'search' : 'code';
}

function keyboardSource() {
  if (ime) return 'android-insets';

  if (
    process.env.PROBE_KEYBOARD_FRAMES === '1' &&
    process.env.PROBE_ANDROID_STATE !== '1'
  )
    return 'frame-replay';

  return 'unsupported';
}

function snapshot() {
  const owner = state.currentlyFocusedInput();

  const focus = owner ? ownerName(owner) : 'none';

  const registered = {
    address: Boolean(host && state.isTextInput(host)),
    code: Boolean(code && state.isTextInput(code)),
  };

  return {
    focus,
    registered: arena ? { search: registered.code } : registered,
    softKeyboard: keyboardSource(),
    reportedVisible: keyboardModule.isVisible(),
    metrics: keyboardModule.metrics() ?? null,
  };
}

export function keyboardAction(line) {
  const current = snapshot();
  const before = issued;

  if (line === 'keyboard inspect') {
    process.stdout.write('keyboard\t' + JSON.stringify(current) + '\nend\n');
  } else if (line === 'keyboard dismiss' && current.focus !== 'none')
    keyboardModule.dismiss();
  else if (
    line === 'keyboard restore' &&
    (current.registered.address || current.registered.search) &&
    current.focus === 'none'
  )
    state.focusTextInput(arena ? code : host);

  if (line !== 'keyboard inspect' && before === issued)
    process.stdout.write('inputCommand\tunsupported\nend\n');
}
