import { androidColor } from './colors.mjs';
import { commandsFor } from './commands.mjs';
import { sharedStates } from './shared-state.mjs';
import { sentNames, styleAttributes } from './style-attributes.mjs';

const hostView = 'ExpoUI:HostView';

const alphabetical = (a, b) => a.localeCompare(b);

// Expo UI's Compose tree as the Compose peer mounts it: [view, tag, props, children].
function node({ type, tag, props, children }) {
  if (!type?.startsWith('ExpoUI:'))
    throw new Error(
      'Only Expo UI views may sit in a Compose Host, not ' + type,
    );
  const { children: _elements, ...rest } = props;

  // Yoga places the Host: alone it is given the window, in a React tree its style goes to Yoga.
  if (type === hostView) {
    delete rest.style;
    rest.sharedStates = sharedStates();
  }

  return [type.slice(7), tag, rest, children.map(node)];
}

function describe(tree, props) {
  const views = new Set(tree.match(/(?<=\[")[A-Z]\w+View(?=",\d)/g));
  console.error('source Compose tree', [...views].sort(alphabetical).join(' '));
  console.error('source Compose scheme', props.colorScheme);
}

// The frame row for one Compose Host.
export function composeHostRow(props, children, tag) {
  const tree = JSON.stringify(node({ type: hostView, tag, props, children }));

  describe(tree, props);

  return ['composeTree', tree];
}

const flat = (style) =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style ?? {});

const absent = (value) => typeof value === 'function' || value == null;

// A style as React Native's view config sends it: the keys it knows, each through its processor.
function nativeStyle(style) {
  const known = styleAttributes();
  const sent = {};

  for (const [key, value] of Object.entries(flat(style))) {
    if (!Object.hasOwn(known, key) || absent(value)) continue;
    const { process } = known[key];

    sent[key] = process ? process(value) : value;
  }

  return sent;
}

/*
 * Props as React Native sends them to Android: the style's keys among them, colours as its
 * signed integers, and no handlers, which stay with React: Android is told only that a view
 * wants its layout.
 */
function nativeProps(
  { style, children: _children, ref: _ref, ...props },
  names,
) {
  const sent = nativeStyle(style);

  if (props.onLayout) sent.onLayout = true;

  for (const [key, value] of Object.entries(props)) {
    if (absent(value) || (names && !names.has(key))) continue;
    // React Native's Text has turned some of its colours into integers already.
    sent[key] =
      /color(android)?$/i.test(key) && typeof value === 'string'
        ? androidColor(value)
        : value;
  }

  return sent;
}

// The prototype's stack elements are React Native Screens' views in the Android window.
const names = {
  PhoneStack: 'RNSScreenStack',
  PhoneScreen: 'RNSScreen',
  // The Mac gives the window no camera: the preview's place stays empty.
  Camera: 'View',
};

const header = 'RNSScreenStackHeaderConfig';

const input = 'AndroidTextInput';

// Events a text input reports only when asked: its view config sends their handlers as true.
const asked = [
  'onSelectionChange',
  'onContentSizeChange',
  'onKeyPress',
  'onScroll',
];

function inputProps(view) {
  const sent = nativeProps(view.props);

  for (const name of asked) if (view.props[name]) sent[name] = true;

  return sent;
}

function sentProps(name, view) {
  const sent =
    name === input
      ? inputProps(view)
      : nativeProps(view.props, sentNames(name));

  const commands = commandsFor(view.tag);

  return commands ? { ...sent, commands } : sent;
}

// The views a React Android view manager mounts here.
const mounted = new Set([
  'View',
  'RCTText',
  'RCTVirtualText',
  input,
  'RCTScrollView',
  'AndroidHorizontalScrollView',
  'AndroidHorizontalScrollContentView',
  'RNSScreenStack',
  'RNSScreen',
  header,
  'RNSScreenStackHeaderSubview',
  'RNSSearchBar',
]);

// A React Native view as React Android mounts it: [view, tag, props, children].
function reactNode(view, found) {
  if (view.text !== undefined)
    return ['RCTRawText', 0, { text: view.text }, []];

  if (view.type === hostView) {
    const [name, tag, props, children] = node(view);

    found.hosts.push(view.props);

    return [name, tag, { ...props, style: nativeProps(view.props) }, children];
  }

  const name = names[view.type] ?? view.type;

  if (!mounted.has(name) && !name.startsWith('RNSVG'))
    throw new Error('No React Android peer mounts ' + view.type);

  if (name === header) found.headers.push(view.props);

  return [
    name,
    view.tag,
    sentProps(name, view),
    view.children.map((child) => reactNode(child, found)),
  ];
}

const compose = process.env.PROBE_COMPOSE === '1';

function rows(view) {
  const found = { hosts: [], headers: [] };
  const tree = JSON.stringify(reactNode(view, found));

  if (found.hosts.length) describe(tree, found.hosts.at(-1));

  return { tree, shown: found.headers.at(-1) };
}

/*
 * The frame rows for the stack: every page with its header, mounted by React Native Screens'
 * own Android views. The shown header's title names the screen.
 */
function stackRows(stack) {
  const { tree, shown } = rows(stack);

  console.error(
    'source Stack header',
    shown.hidden ? 'hidden' : 'shown',
    shown.title,
  );

  // The Android window holds its own header: the host draws no title of its own above it.
  return [
    ['androidStack', shown.hidden ? '' : shown.title],
    ['composeTree', tree],
  ];
}

/*
 * The frame rows for what React Android mounts: the stack, or outside one a View the kit drew
 * through Uniwind. Null for another node, and outside Compose mode.
 */
export function reactTreeRows(view) {
  if (!compose) return null;

  if (view.type === 'PhoneStack') return stackRows(view);

  if (view.type !== 'View' || !Array.isArray(view.props.style)) return null;

  return [['composeTree', rows(view).tree]];
}
