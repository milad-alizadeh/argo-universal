import { EventEmitter } from 'node:events';
import { composeEvent } from './android-layout/argo/kit/compose-event.mjs';
import { eventDispatch } from './android-layout/argo/kit/event-dispatch.mjs';
import {
  expireMeasures,
  measurer,
} from './android-layout/argo/kit/measures.mjs';
import { textInputInstance } from './android-layout/argo/kit/text.mjs';
/*
 * The real RN JS renderer calls this small persistent shadow-tree implementation.
 * Every update supplies a complete prop snapshot. We do not implement C++ Fabric.
 */
import {
  deliverClick,
  deliverContact,
  setResponder,
} from './arena/contact.mjs';
import { measure } from './arena/measure.mjs';
import { closeRequest } from './arena/modal.mjs';
import { phase } from './arena/phase.mjs';
import {
  customBubblingEventTypes,
  customDirectEventTypes,
} from './fabric-events.mjs';
import { frame, root } from './frame.mjs';
import { connectCode } from './input/code.mjs';
import { inputInstance } from './input/ownership.mjs';
import { deliverText } from './input/text-events.mjs';

let dispatch,
  renderer,
  mounted = new Map();

export function connectRenderer(loaded) {
  renderer = loaded;

  return loaded;
}

const names = [
  'PhoneScreen',
  'PhoneStack',
  'View',
  'Text',
  'Body',
  'Switch',
  'ComposeRow',
  'ComposeLabel',
  'ComposeSwitch',
  'Picker',
  'ExpoPicker',
  'ExpoButton',
  'RowStack',
  'RowImage',
  'RowSpacer',
  'RowLabel',
  'RowValue',
  'ExpoSlot',
  'ExpoText',
  'Camera',
  'Pressable',
  'Section',
  'Footer',
  'Address',
  'InputHost',
  'Code',
  'Message',
  'Button',
  'Glass',
];

const configs = new Map(
  names.map((name) => [name, { uiViewClassName: name, validAttributes: {} }]),
);

function materialize(node, next, parent = null) {
  if (next.has(node.tag)) throw new Error('Duplicate Fabric tag ' + node.tag);
  next.set(node.tag, node);
  node.parent = parent;

  if (node.type === 'RCTRawText') return { text: node.props.text };
  const props = { ...node.props };

  if (node.type.startsWith('RNSScreen'))
    console.error(
      'source screen props',
      node.type,
      node.tag,
      JSON.stringify([
        props.activityState,
        props.hidden,
        props.stackPresentation,
        props.style,
      ]),
    );

  connectEvents(node, props);

  return {
    tag: node.tag,
    type: node.type,
    props,
    children: node.children.map((child) => materialize(child, next, node)),
  };
}

function emit(tag, name, payload) {
  const target = mounted.get(tag);

  if (!target) throw new Error(`Detached Fabric target ${name} ${tag}`);
  console.error('source Fabric event', name, tag);
  dispatch(target.handle, name, { ...payload, target: tag });
}

function deliverLayout(line) {
  const [, tag, x, y, width, height] = line.split(' ').map(Number);
  const node = mounted.get(tag);

  if (!node) return;

  if (
    !node.props.observeKeyboardLayout ||
    ![x, y, width, height].every(Number.isFinite)
  )
    throw new Error('Invalid layout target');
  emit(tag, 'topLayout', { layout: { x, y, width, height } });
}

function commit(tag, children) {
  if (tag !== 1) throw new Error('Only one Fabric surface supported');
  phase('commit');
  const next = new Map();
  root.children = children.map((child) => materialize(child, next));
  mounted = next;
  expireMeasures();
  connectRoot();
  show();
}

let queued = false;

/*
 * Android mounts the latest tree when the JS task ends, so a commit that a layout effect
 * replaces at once is never on screen. The Mac renderer draws every commit.
 */
export function show() {
  if (process.env.PROBE_COMPOSE !== '1') return frame();

  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    frame();
  });
}

function connectRoot() {
  root.contact = (pair) => deliverContact(pair, emit);
  root.deliverLayout = deliverLayout;
  root.text = (line) => {
    // Regression mode replays the mounted tree before React receives the edit.
    if (
      process.env.PROBE_REPLAY_OLD_TEXT === '1' &&
      /(?:^textEdit |\|)topChange /.test(line)
    )
      frame();
    deliverText(line, mounted, emit);
  };

  root.composeEvent = (line) => composeEvent(line, mounted, emit);
  root.modalClose = (line) => closeRequest(line, mounted, emit);
  root.accessAction = (line) => {
    const [action, value] = line.split(' ');
    const tag = Number(value);

    if (action === 'viewEscape') return root.escape(tag);

    if (typeof mounted.get(tag)?.props.onClick !== 'function')
      throw new Error('Missing Android click handler');

    deliverClick(tag, emit);
  };

  root.escape = (tag) => {
    if (typeof mounted.get(tag)?.props.onAccessibilityEscape !== 'function')
      throw new Error('Detached escape target');

    emit(tag, 'topAccessibilityEscape', {});
  };
}

const manager = {
  setIsJSResponder: setResponder,
  registerEventHandler(fn) {
    dispatch = fn;
  },
  createNode(...args) {
    const [tag, type, surface, props, handle] = args;

    if (surface !== 1) throw new Error('Invalid surface');

    return { tag, type, props, handle, children: [] };
  },
  appendChild(parent, child) {
    parent.children.push(child);
  },
  createChildSet: () => [],
  appendChildToSet(set, child) {
    set.push(child);
  },
  cloneNodeWithNewChildren: (node) => ({ ...node, children: [] }),
  cloneNodeWithNewProps: (node, props) => ({ ...node, props }),
  cloneNodeWithNewChildrenAndProps: (node, props) => ({
    ...node,
    props,
    children: [],
  }),
  completeRoot: commit,
};

function measureFor(tag, type) {
  if (process.env.ARENA_LAYOUT) return (callback) => measure(tag, callback);

  return process.env.PROBE_COMPOSE === '1'
    ? measurer({ tag, type }, show)
    : undefined;
}

export const fabric = {
  fabricUIManager: manager,
  createPublicRootInstance: (tag) => ({ tag }),
  createPublicInstance(tag, config, handle) {
    const instance = {
      tag,
      config,
      handle,
      ...(config.uiViewClassName === 'AndroidTextInput'
        ? textInputInstance
        : inputInstance(config.uiViewClassName)),
      measure: measureFor(tag, config.uiViewClassName),
    };

    return nativeEvents ? new nativeEvents.HostElement(instance) : instance;
  },
  createAttributePayload: (props) => props,
  diffAttributePayloads: (old, props) => (old === props ? null : props),
  RawEventEmitter: new EventEmitter(),
  ReactFiberErrorDialog: { showErrorDialog: () => true },
  ReactNativeViewConfigRegistry: {
    customBubblingEventTypes,
    customDirectEventTypes,
    get(type) {
      /*
       * Expo UI's Compose views take any prop; the Compose peer checks them. React Android's
       * text views and React Native Screens' views take theirs from their own view managers.
       */
      if (
        /^(ExpoUI:|RCT|RNS|Android(TextInput|HorizontalScroll))/.test(type) &&
        !configs.has(type)
      )
        configs.set(type, { uiViewClassName: type, validAttributes: {} });

      if (!configs.has(type))
        throw new Error('Unsupported Fabric view ' + type);

      return configs.get(type);
    },
  },
};

// The Android window's React Native dispatches events its current way; the others, its older one.
const nativeEvents =
  process.env.PROBE_COMPOSE === '1'
    ? eventDispatch({
        registry: fabric.ReactNativeViewConfigRegistry,
        manager,
        mounted: (tag) => mounted.get(tag),
        instanceOf: (handle) =>
          renderer.getPublicInstanceFromInternalInstanceHandle(handle),
      })
    : null;

if (nativeEvents) {
  fabric.dispatchNativeEvent = nativeEvents.dispatchNativeEvent;
  fabric.ReactNativeFeatureFlags = {
    enableNativeEventTargetEventDispatching: () => true,
  };
}

// What the renderer imports besides React and the scheduler, or undefined.
export function fabricDependency(id) {
  if (id === 'react-native/setup-env') return {};

  return id === 'react-native/react-private-interface' ? fabric : undefined;
}

export function registerScreens(specs) {
  for (const type of [
    'RNSScreenNavigationContainer',
    'RNSScreenContainer',
    'RNSScreen',
    'RNSScreenStack',
    'RNSScreenContentWrapper',
    'RNSScreenStackHeaderConfig',
  ]) {
    const spec = specs.get(type);

    if (!spec) throw new Error('Missing Codegen schema ' + type);

    const validAttributes = Object.fromEntries(
      spec.props.map((p) => [p.name, true]),
    );

    configs.set(type, {
      uiViewClassName: type,
      validAttributes: { ...validAttributes, style: true },
    });
  }
}

function connectAddress(node, props) {
  if (node.type === 'Address' && process.env.PROBE_EXPO_ADDRESS === '1') {
    props.onTextChange = (value) => emit(node.tag, 'topTextChange', { value });
    props.onFocusChange = (value) =>
      emit(node.tag, 'topFocusChange', { value });
  }

  if (
    node.type === 'Address' &&
    props.editable &&
    process.env.PROBE_SEARCH_INPUT === '1'
  ) {
    props.onFocus = () => emit(node.tag, 'topFocus', {});
    props.onBlur = () => emit(node.tag, 'topBlur', {});
  }
}

function connectEvents(node, props) {
  connectAddress(node, props);

  if (node.type === 'Code') connectCode(node, props, emit);

  if (node.type === 'ExpoButton')
    props.onButtonPress = () => emit(node.tag, 'topButtonPress', {});

  if (node.type === 'Switch')
    props.onIsOnChange = ({ nativeEvent }) =>
      emit(node.tag, 'topIsOnChange', nativeEvent);

  if (node.type === 'ExpoPicker')
    props.onSelectionChange = (selection) =>
      emit(node.tag, 'topSelectionChange', { selection });

  if (node.type === 'ComposeRow')
    props.onRowChange = (value) => emit(node.tag, 'topRowChange', { value });
}
