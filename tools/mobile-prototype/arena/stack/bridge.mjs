let owner;

const views = new Map();

let moving = false;

let dismissed;

function collect(node, result = []) {
  for (const child of node.children ?? []) {
    if (child.type === 'RNSScreen') result.push(child);
    else if (child.type !== 'RNSScreenStack') collect(child, result);
  }

  return result;
}

function includesHome(n) {
  return (
    n.props?.testID === 'homeScreen-searchBoxButton' ||
    n.children?.some((c) => c.type !== 'RNSScreenStack' && includesHome(c))
  );
}

export function track(n) {
  if (n.type !== 'RNSScreenStack') {
    for (const c of n.children ?? []) track(c);

    return;
  }

  const stack = collect(n);

  if (!owner && stack.some(includesHome)) owner = n.tag;

  if (n.tag !== owner) {
    for (const c of n.children ?? []) track(c);

    return;
  }

  register(n, stack);
}

export function register(n, stack) {
  n.stack = stack.map((s) => s.tag);
  const p = stack.at(-1).props;
  n.screenProps = {
    active: p.activityState,
    gesture: p.gestureEnabled !== false,
    allowInteractions: p.ios26AllowInteractionsDuringTransition,
    preventDismiss: p.preventNativeDismiss,
    duration: p.transitionDuration,
    hideKeyboard: p.hideKeyboardOnSwipe,
    animation: p.stackAnimation,
  };

  for (const screen of stack) {
    if (!views.has(screen.tag))
      console.error(
        'source handlers',
        screen.tag,
        Object.keys(screen.props)
          .filter((k) => k.startsWith('on'))
          .join(','),
      );
    views.set(screen.tag, screen.props);
    screen.covered = screen !== stack.at(-1);
  }
}

export function lifecycle(line, frame) {
  const [, id, kind, ...values] = line.split(' ');
  const p = views.get(Number(id));

  if (!p) throw new Error('Unregistered native screen ' + id);

  if (kind === 'Progress') {
    const [progress, closing, goingForward] = values.map(Number);

    return p.onTransitionProgress({
      nativeEvent: { target: Number(id), progress, closing, goingForward },
    });
  }

  if (kind === 'Dismiss') {
    dismissed = Number(id);

    return;
  }

  transition(id, kind, frame);
}

function transition(id, kind, frame) {
  if (kind === 'WillDisappear') moving = true;

  if (kind === 'Settled') {
    if (dismissed) {
      views.delete(dismissed);
      dismissed = undefined;
    }

    if (moving) finish(frame);

    return;
  }

  deliver(id, kind, views.get(Number(id)));
}

function finish(frame) {
  moving = false;

  if (process.env.PROBE_ANDROID_STATE === '1')
    process.stdout.write('stackSettled\nend\n');
  frame();
}

function deliver(id, kind, p) {
  const callback = p['on' + kind];

  if (callback) {
    console.error('source native callback', id, kind);
    callback({ nativeEvent: { target: Number(id) } });
  }
}
