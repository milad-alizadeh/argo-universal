import { installOwnership, hostField, keyboardAction } from './ownership.mjs';

let current, controlled;

let focused = false;

const enabled = process.env.PROBE_EXPO_ADDRESS === '1';

export function addressBinding({ bindings, load, workspace, expoUi }) {
  if (!enabled) return 'Address';
  const ui = '@expo/ui/swift-ui';
  const React = bindings.react;
  bindings['../../State'] = {
    getStateId: (state) => state?.id,
    useWorkletProp: () => {},
  };
  installOwnership(bindings);
  Object.assign(bindings[ui + '/modifiers'], {
    multilineTextAlignment: (alignment) => ({ alignment }),
    keyboardType: (keyboard) => ({ keyboard }),
    autocorrectionDisabled: () => ({}),
    textInputAutocapitalization: () => ({}),
    accessibilityLabel: (accessibilityLabel) => ({ accessibilityLabel }),
  });
  Object.assign(bindings[ui], {
    VStack: ({ children }) => children,
    TextField: load(expoUi + '/swift-ui/TextField/index.tsx').TextField,
    useNativeState(value) {
      const cell = React.useRef(value);

      const state = React.useMemo(
        () => ({
          id: 1,
          get: () => cell.current,
          set: (next) => {
            cell.current = next;
          },
        }),
        [],
      );

      current = state;
      controlled = value;

      return state;
    },
  });

  const Field = load(
    workspace + '/packages/kit/src/primitives/fields/field-text/field-text.ios',
  ).FieldText;

  return hostField({
    React,
    Field,
    keyboard: load(expoUi + '/keyboard/index.tsx'),
  });
}

export function addressRow(p) {
  if (!enabled) return ['address', p.title, p.placeholder, p.value];
  const mods = Object.assign({}, ...p.modifiers);

  if (
    mods.keyboard !== 'url' ||
    mods.alignment !== 'leading' ||
    mods.disabled ||
    mods.accessibilityLabel !== 'Address' ||
    p.text !== current.id
  )
    throw new Error('Unsupported Expo Address field');

  return [
    'address',
    mods.accessibilityLabel,
    p.placeholder,
    controlled,
    focused ? 'focused' : 'idle',
  ];
}

export function addressEvent(line, field, frame) {
  if (enabled && line.startsWith('keyboard ')) {
    return keyboardAction(line) ?? true;
  }

  if (!enabled || !field) return false;

  if (line.startsWith('address ')) {
    current.set(line.slice(8));
    field.onTextChange(current.get());
  } else if (line.startsWith('addressFocus ')) {
    focused = line.endsWith('1');
    field.onFocusChange(focused);
    frame();
  } else return false;

  return true;
}
