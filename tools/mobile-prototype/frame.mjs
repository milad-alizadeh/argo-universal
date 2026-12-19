import readline from 'node:readline';
import {
  composeHostRow,
  reactTreeRows,
} from './android-layout/argo/kit/tree.mjs';
import { appearanceRow, receiveAppearance } from './appearance.mjs';
import { measured } from './arena/measure.mjs';
import { phase } from './arena/phase.mjs';
import { pushLanguage } from './arena/route.mjs';
import { layout, scene, focusReceived } from './arena/scene.mjs';
import { lifecycle } from './arena/stack/bridge.mjs';
import { setCamera } from './camera.mjs';
import { buttonRow } from './disclosure.mjs';
import { addressEvent, addressRow } from './input/address.mjs';
import { codeEvent, codeRow } from './input/code.mjs';
import { codeFocus, keyboardAction } from './input/ownership.mjs';
import { changeState, keyboardFrames } from './lifecycle/bridge.mjs';
import { receiveLifecycle } from './lifecycle/device.mjs';
import { back, drawPages } from './navigation/routes.mjs';
import {
  appendPermission,
  answerCamera,
  deliverCameraEvent,
} from './permissions/camera.mjs';
import { pickerOptions } from './picker.mjs';
import { countFrame, settled, touched } from './settled.mjs';

export const root = { children: [] },
  actions = [];

let codeField, addressField, toggle, camera, picker;

function resetTargets() {
  camera = null;
  toggle = null;
  picker = null;
  codeField = null;
  addressField = null;
  actions.length = 0;
}

export function frame() {
  countFrame();
  phase('frame');
  resetTargets();
  const lines = [];

  function visit({ type, tag, props: p, children }) {
    const mounted = reactTreeRows({ type, tag, props: p, children });

    if (mounted) return lines.push(...mounted);

    if (type === 'PhoneStack')
      return drawPages({ children, backMode: p.backMode }, lines, visit);

    if (specialRow({ type, p, children }, lines)) return;

    remember(type, p);
    const row = rows[type]?.(p, children, tag);

    if (row) lines.push(row);

    if (type !== 'Pressable' && type !== 'Button')
      for (const child of children) visit(child);

    if (type === 'Section' && p.footer) lines.push(['footer', p.footer]);
  }

  layoutFrame(lines, visit);
}

function layoutFrame(lines, visit) {
  let shown = root.children[0];

  if (shown && process.env.ARENA_NORMAL === '1') {
    const output = scene(shown, actions, remember);
    lines.push(...output.lines);
    shown = output.shown;
    phase('scene');
  } else for (const child of root.children) visit(child);

  if (root.children.length && process.env.ARENA_LAYOUT)
    lines.unshift([
      'layout',
      JSON.stringify(layout(shown), (_, v) =>
        v === null || (typeof v === 'number' && !Number.isFinite(v))
          ? undefined
          : v,
      ),
    ]);

  phase('serialized', lines[0]?.[1]?.length);
  publish(lines);
  phase('written');
}

function publish(lines) {
  appendPermission(lines);
  appearanceRow(lines);

  if (lines.length)
    process.stdout.write(lines.map((l) => l.join('\t')).join('\n') + '\nend\n');
}

function control(type, p) {
  if (type === 'Switch') {
    if (toggle || p.modifiers.some((m) => !m.disabled) || !p.label)
      throw new Error('unsupported native ToggleView props');
    toggle = p;

    return [
      type,
      'native',
      p.label,
      String(p.isOn),
      p.modifiers.length ? 'disabled' : 'ready',
    ];
  }

  const index = p.options.findIndex((x) => x.value === p.value);
  const value = p.options[index].label;

  const id =
    actions.push(() =>
      p.onValueChange(p.options[(index + 1) % p.options.length].value),
    ) - 1;

  return [
    type,
    id,
    p.label ?? p.title,
    value,
    p.disabled ? 'disabled' : 'ready',
  ];
}

const rows = {
  Camera: (p) => [
    'camera',
    p.facing,
    p.barcodeScannerSettings.barcodeTypes.join(','),
  ],
  View: ({ style: s, testID }) => {
    if (testID === 'scene') return ['scene', s.width, s.height];

    if (testID === 'window-band-leading-capsule')
      return ['box', s.left, s.top, s.width, s.height];

    if (s?.backgroundColor && s.position === 'absolute')
      return ['stripe', s.left, s.width, s.backgroundColor];
  },
  Glass: (p) => [
    'glass',
    p.glassEffectStyle,
    p.style,
    p.colorScheme,
    String(p.isInteractive),
    p.tintColor ?? 'absent',
  ],
  Pressable: (p) => [
    'effectButton',
    actions.push(p.onPress) - 1,
    p.accessibilityLabel,
  ],
  Message: (p) => ['message', p.title, p.description],
  Address: addressRow,
  Footer: (_, children) => ['bottom', children.length],
  Button: (p) => {
    const enabled =
      p.variant === 'secondary' ||
      p.variant === 'text' ||
      p.label === 'Continue' ||
      p.label === 'Enter code instead';

    const id =
      (enabled || (process.env.PAIR_RUN && p.label === 'Connect')) &&
      !p.disabled
        ? actions.push(p.onPress) - 1
        : -1;

    return ['button', id, p.label, p.variant ?? 'primary'];
  },
  'ExpoUI:HostView': composeHostRow,
  Switch: (p) => control('Switch', p),
  Picker: (p) => control('Picker', p),
};

const callbacks = [];

if (process.env.GLASS_SCENE || process.env.ARENA_LAYOUT)
  globalThis.requestAnimationFrame = (fn) => {
    if (callbacks.push(fn) === 1) process.stdout.write('requestTick\nend\n');
  };

readline
  .createInterface({ input: process.stdin })
  .on('line', (line) => {
    if (receiveNative(line)) return;
    phase('receive-' + line.split(' ', 1)[0]);

    if (process.env.PROBE_SEARCH_INPUT === '1' && line.startsWith('keyboard '))
      keyboardAction(line);
    else if (
      process.env.PROBE_SEARCH_INPUT === '1' &&
      (line === 'focus' || line === 'blur')
    ) {
      const active = line === 'focus';
      codeFocus(active);
      focusReceived(active);

      if (active) addressField.onFocus();
      else addressField.onBlur();
    } else if (line === 'back') back();
    else if (line.startsWith('selection ')) picker(Number(line.slice(10)));
    else if (line.startsWith('lifecycle ')) void changeState(line, frame);
    else if (line.startsWith('stack ')) lifecycle(line, frame);
    else if (line === 'push language') pushLanguage();
    else if (line.startsWith('measured ')) measured(line);
    else fieldCommand(line);
  })
  .on('close', () => process.exit());

function fieldCommand(line) {
  if (addressEvent(line, addressField, frame) || codeEvent(line, codeField))
    return;

  if (line.startsWith('decision ')) void answerCamera(line.slice(9));
  else if (line.startsWith('fixture '))
    return camera && deliverCameraEvent(camera, line);
  else if (line.startsWith('toggle ') && toggle)
    toggle.onIsOnChange({ nativeEvent: { isOn: line === 'toggle true' } });
  else if (line === 'tick') {
    for (const f of callbacks.splice(0)) f(performance.now());
  } else if (line.startsWith('camera ')) setCamera(line.slice(7));
  else if (line === 'focus' && addressField) {
    focusReceived();
    addressField.onFocus?.();
  } else if (line.startsWith('address ') && addressField)
    addressField.onChangeText(line.slice(8));
  else actions[Number(line)]?.();
}

function composeRow(p, children, lines) {
  const [label, view] = children;
  const action = p.modifiers.find((m) => m?.role === 'switch');

  if (
    !action ||
    label.type !== 'ComposeLabel' ||
    view.type !== 'ComposeSwitch' ||
    view.props.nativeClickable ||
    view.props.value !== action.value
  )
    throw new Error('unsupported Compose row');
  toggle = {
    onIsOnChange(event) {
      if (event.nativeEvent.isOn === action.value)
        throw new Error('no state change');
      p.onRowChange(event.nativeEvent.isOn);
    },
  };
  lines.push([
    'Switch',
    'native',
    label.children[0].text,
    String(action.value),
    action.enabled ? 'ready' : 'disabled',
  ]);
}

function remember(type, p) {
  if (type === 'Camera') camera = p;

  if (type === 'Code') throw new Error('Unexpected standalone code input');

  if (type === 'Address') addressField = p;
}

function mountPicker(props, slots, lines) {
  const [label, content] = slots;

  if (
    picker ||
    label.props.name !== 'label' ||
    content.props.name !== 'content' ||
    props.modifiers[0].style !== 'menu'
  )
    throw new Error('Unsupported picker slots');
  const title = label.children[0].props.text;

  const { options, selected } = pickerOptions(content, props.selection, title);

  picker = (index) => {
    console.error('source Expo PickerView selection', index);
    props.onSelectionChange(options[index].tag);
  };

  lines.push([
    'ExpoPicker',
    'nativePicker',
    title,
    selected.label,
    props.modifiers[1].disabled ? 'disabled' : 'ready',
    JSON.stringify({ title, options }),
    selected.tag,
  ]);
}

function specialRow({ type, p, children }, lines) {
  if (type === 'View' && children[1]?.type === 'Code') {
    codeField = children[1].props;

    return lines.push(codeRow(children));
  }

  if (type === 'ExpoButton') return lines.push(buttonRow(p, children, actions));

  if (type === 'ExpoPicker' || type === 'ComposeRow') {
    const mount = type === 'ExpoPicker' ? mountPicker : composeRow;
    mount(p, children, lines);

    return true;
  }

  if (type === 'Text' || type === 'Body') {
    return lines.push([type === 'Text' ? 'title' : 'body', children[0].text]);
  }
}

function receiveNative(line) {
  if (receiveLifecycle(line)) return true;

  if (line.startsWith('appearanceEvent ')) {
    if (receiveAppearance(line)) frame();
  } else if (line.startsWith('contact '))
    root.contact(JSON.parse(line.slice(8)));
  else if (line.startsWith('composeEvent ')) root.composeEvent(line);
  else if (line === 'composeTouched') touched();
  else if (line === 'composeSettled') settled(frame);
  else if (line.startsWith('textEdit ')) root.text(line);
  else if (line.startsWith('topRequestClose ')) root.modalClose(line);
  else if (/^(androidClick|viewEscape) /.test(line)) root.accessAction(line);
  else if (line.startsWith('viewLayout ')) root.deliverLayout(line);
  else if (line.startsWith('keyboardFrames '))
    keyboardFrames(JSON.parse(line.slice(15)));
  else return false;

  return true;
}
