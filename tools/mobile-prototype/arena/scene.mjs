import { track } from './stack/bridge.mjs';

function hasTestId(node, id) {
  if (node.props?.testID === id) return node;

  for (const child of node.children ?? []) {
    const found = hasTestId(child, id);

    if (found) return found;
  }
}

let focused = false;

const tracked = process.env.PROBE_SEARCH_INPUT === '1';

export function focusReceived(value = true) {
  focused = value;
}

function activeModal(node) {
  track(node);
  const modal = hasTestId(node, 'modal');

  if (modal && !hasTestId(modal, 'searchHistoryScreen'))
    throw new Error('Unsupported modal');

  return modal;
}

export function scene(node, actions, remember) {
  const modal = activeModal(node);
  const lines = [];

  if (!modal) focused = false;

  let detail;

  function visit(item) {
    if (item.covered || invisible(item)) return;
    const { type, props: p, children } = item;

    if (p?.testID === 'profile-versionText') detail = 'ProfileScreen';

    if (p?.testID?.startsWith('localeOption-')) detail = 'LanguageRegionScreen';

    if (type === 'Button' && supported(p.testID)) {
      item.action = actions.push(p.onPress) - 1;
      lines.push(['button', item.action, p.label, p.variant]);
    }

    if (type === 'Address') address(p, item.tag);

    for (const child of children ?? []) visit(child);
  }

  function address(p, tag) {
    if (p.editable) {
      if (process.env.PROBE_ANDROID_IME === '1')
        lines.push(['editorTag', tag, p.mostRecentEventCount]);
      remember('Address', p);
      const value = tracked ? 'search' : 'focused';
      const inactive = tracked ? 'none' : 'pending';
      lines.push(['focus', focused ? value : inactive]);
    }

    lines.push([
      p.editable ? 'search' : 'hint',
      p.testID,
      p.placeholder,
      p.value,
    ]);
  }

  visit(modal || node);

  if (lines.length) lines.unshift(['title', titleFor(modal, lines, detail)]);

  if (!modal) return { lines, shown: node };

  return composite(node, modal, lines);
}

function composite(node, modal, lines) {
  if (process.env.PROBE_ANDROID_IME === '1') lines.push(['modal', modal.tag]);

  function background(n) {
    return {
      ...n,
      axHidden: true,
      children: (n.children ?? []).filter((c) => c !== modal).map(background),
    };
  }

  return {
    lines,
    shown: {
      type: 'View',
      props: { style: { flex: 1 } },
      children: [background(node), modal],
    },
  };
}

function titleFor(modal, lines, detail) {
  if (modal) return 'SearchHistory';

  if (detail) return detail;

  return lines.some((l) => l[2] === 'homeScreen-searchBoxButton')
    ? 'HomeScreen'
    : 'Tabs';
}

function invisible(item) {
  const style = Object.assign({}, ...[item.props?.style].flat(Infinity));

  return (
    item.props?.hidden === true ||
    item.props?.activityState === 0 ||
    style.display === 'none'
  );
}

/*
 * Expose only the supported guest menu actions. In particular, no clipboard,
 * sign-in, outbound links or locale mutations in this isolated workload.
 */
function supported(id = '') {
  if (id.startsWith('historyListItem-'))
    return (
      id.startsWith('historyListItem-delete-') &&
      process.env.PROBE_HISTORY === '1'
    );

  if (id.startsWith('profileRow-'))
    return id === 'profileRow-LanguageRegionScreen';

  return (
    !id.startsWith('localeOption-') &&
    !['profile-versionText', 'loginButton'].includes(id)
  );
}

function accessibility(props, axHidden) {
  return {
    axHidden: axHidden || props.accessibilityElementsHidden,
    androidClick:
      props.focusable === true && typeof props.onClick === 'function',
    axPressable: typeof props.onPress === 'function',
    identifier: props.testID,
    accessible: props.accessible,
    disabled: props.disabled,
    axState: props.accessibilityState,
    pointerEvents: props.pointerEvents,
    hitSlop: props.hitSlop,
    touchResponder: typeof props.onResponderGrant === 'function',
    axEscape: typeof props.onAccessibilityEscape === 'function',
    axRole: props.accessibilityRole,
    axLabel: props.accessibilityLabel,
  };
}

export function layout({
  type,
  props,
  children,
  tag,
  action,
  stack,
  screenProps,
  axHidden,
}) {
  const style = Object.assign({}, ...[props.style].flat(Infinity));

  if (type === 'RNSScreenStackHeaderConfig' && !props.hidden)
    throw new Error('Visible screen header unsupported');

  if (
    type === 'RNSScreen' &&
    props.stackPresentation &&
    props.stackPresentation !== 'push'
  )
    throw new Error('Unsupported native screen presentation');

  if (type === 'Text' || type === 'Body')
    return textLayout({ type, tag, style, children });

  return {
    tag,
    stack,
    screenProps,
    action: type === 'Button' && process.env.ARENA_NORMAL !== '1' ? 0 : action,
    ...accessibility(props, axHidden),
    observeKeyboardLayout: props.observeKeyboardLayout,
    editable: props.editable,
    value: props.value,
    placeholder: props.placeholder,
    hintColor: props.placeholderTextColor,
    active: props.activityState,
    hidden: props.hidden || style.display === 'none',
    type,
    style,
    asset: props.asset,
    vector: props.vector,
    resizeMode: props.resizeMode,
    children: children.map(layout),
  };
}

function textLayout({ type, tag, style, children }) {
  return {
    tag,
    type,
    style,
    text: children
      .map((child, index) => {
        // Reserve a final, empty inline spacer without painting a glyph.
        if (
          index === children.length - 1 &&
          child.type === 'View' &&
          !child.children.length &&
          typeof child.props.style?.width === 'number' &&
          Object.keys(child.props.style).length === 1
        ) {
          style.marginEnd = (style.marginEnd ?? 0) + child.props.style.width;

          return '';
        }

        if (typeof child.text !== 'string')
          throw new Error('Unsupported nested attributed text');

        return child.text;
      })
      .join(''),
  };
}
