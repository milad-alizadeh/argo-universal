import { command } from './commands.mjs';
import { nativeSource } from './native-source.mjs';

const esModule = (values) => ({ __esModule: true, ...values });

let state;

// What React Native's host instance does for a text input's focus() and blur().
export const textInputInstance = {
  focus() {
    state.focusTextInput(this);
  },
  blur() {
    state.blurTextInput(this);
  },
};

/*
 * React Native's own Text.js and TextInput.js, over the views React Android mounts. Host
 * substitutes: the native component names and the command channel. `shared` is what its views
 * import too (views.mjs).
 */
export function textComponents({ shared, show }) {
  const Commands = {
    focus: command('focus', show),
    blur: command('blur', show),
    setTextAndSelection: command('setTextAndSelection', show),
  };

  const Text = nativeSource('Text/Text.js', {
    ...shared,
    './TextNativeComponent': {
      NativeText: 'RCTText',
      NativeVirtualText: 'RCTVirtualText',
      NativeSelectableText: 'RCTText',
    },
  });

  const android = esModule({ default: 'AndroidTextInput', Commands });

  const inputs = {
    ...shared,
    '../../Text/Text': Text,
    '../../Components/TextInput/AndroidTextInputNativeComponent': android,
    './AndroidTextInputNativeComponent': android,
    '../../Components/TextInput/RCTSingelineTextInputNativeComponent': {},
    '../../ReactNative/RendererProxy': { findNodeHandle: (node) => node?.tag },
  };

  const TextInputState = nativeSource(
    'Components/TextInput/TextInputState.js',
    inputs,
  );

  state = TextInputState.default;

  const TextInput = nativeSource('Components/TextInput/TextInput.js', {
    ...inputs,
    './TextInputState': TextInputState,
  });

  return { Text: Text.default, TextInput: TextInput.default, TextInputState };
}
