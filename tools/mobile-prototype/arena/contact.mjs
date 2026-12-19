import { createRequire } from 'node:module';
import { measureOnGrant } from './measure.mjs';

const load = createRequire(import.meta.url);

function moduleFor(name, imports = {}) {
  const exports = {};
  load('./.local/lifecycle/' + name + '.cjs')((path) => {
    const key = path.split('/').at(-1).replace(/\.js$/, '');

    if (!Object.hasOwn(imports, key))
      throw new Error('Unsupported Pressability dependency ' + path);

    return imports[key];
  }, exports);

  return exports;
}

export function pressHook(react) {
  const android =
    process.env.PROBE_LAYOUTLIB === '1' &&
    process.env.PROBE_ANDROID_STATE === '1';

  if (!android && process.env.PROBE_TOUCH !== '1')
    return { usePressability: () => null };
  const events = moduleFor('PressabilityPerformanceEventEmitter');
  events.default.addListener(({ signal, nativeTimestamp }) =>
    console.error('source Pressability', signal, nativeTimestamp),
  );

  const Pressability = moduleFor('Pressability', {
    Platform: { OS: android ? 'android' : 'ios' },
    SoundManager: {
      playTouchSound() {
        console.error('source Android touch sound suppressed');
      },
    },
    UIManager: {},
    HoverState: { isHoverEnabled: () => false },
    ReactNativeFeatureFlags: {
      shouldPressibilityUseW3CPointerEventsForHover: () => false,
    },
    Rect: moduleFor('Rect'),
    PressabilityPerformanceEventEmitter: events,
    invariant: (ok, message) => {
      if (!ok) throw new Error(message);
    },
  });

  return {
    usePressability: moduleFor('usePressability', { react, Pressability })
      .default,
    Opacity: android ? opacityControl(react, Pressability) : null,
  };
}

// The Android driver consumes the scalar frame configuration.
function timingClass() {
  const Animation = moduleFor('Animation', {
    NativeAnimatedHelper: {
      shouldUseNativeDriver: (config) => config.useNativeDriver,
    },
    ReactNativeFeatureFlags: {},
    AnimatedProps: null,
  });

  return moduleFor('TimingAnimation', {
    Animation,
    AnimatedColor: null,
  }).default;
}

class InitialOpacity {
  constructor(value) {
    this.initial = value;
  }
  resetAnimation() {}
}

function opacityControl(react, Pressability) {
  const Timing = timingClass();

  const Animated = {
    Value: InitialOpacity,
    timing(value, config) {
      return {
        start() {
          const curve = new Timing(config).__getNativeAnimationConfig();
          process.stdout.write(
            'opacity\t' +
              [curve.toValue, ...curve.frames].join(' ') +
              '\nend\n',
          );
          console.error(
            'source TouchableOpacity timing',
            JSON.stringify({
              initial: value.initial,
              duration: config.duration,
              native: config.useNativeDriver,
              ...curve,
            }),
          );
        },
      };
    },
    View(props) {
      const [style] = props.style;

      return react.createElement('Button', {
        ...props,
        style,
        label: props.testID,
        variant: 'secondary',
        onPress() {
          throw new Error('TouchableOpacity requires responder input');
        },
      });
    },
  };

  return moduleFor('TouchableOpacity', {
    react,
    Pressability,
    Animated,
    Platform: { OS: 'android' },
    PressabilityDebug: { PressabilityDebugView: () => null },
    Easing: moduleFor('Easing'),
    flattenStyle: moduleFor('flattenStyle'),
  }).default;
}

let responder;

export function setResponder(node, active) {
  // React Android's own touches may move the responder from a child to its parent.
  if (
    process.env.PROBE_COMPOSE !== '1' &&
    ((active && responder != null) || (!active && responder !== node.tag))
  )
    throw new Error('Unexpected responder transfer');
  responder = active ? node.tag : null;
  console.error('source Fabric responder', node.tag, active);
}

let pressCount = 0;

export function deliverClick(tag, emit) {
  const before = pressCount;
  emit(tag, 'topClick', {});
  console.error('source Android topClick', tag, pressCount - before);

  if (pressCount !== before + 1) throw new Error('Expected one Android press');
}

export function observePress(handler) {
  if (!handler) return handler;

  return (event) => {
    pressCount++;

    return handler(event);
  };
}

function moveContact(moves, emit, target) {
  for (const [name, point] of moves) {
    if (
      name !== 'touchMove' ||
      point.target !== target ||
      point.touches.length !== 1 ||
      point.changedTouches.length !== 1
    )
      throw new Error('Invalid touch move');
    emit(target, 'topTouchMove', point);

    if (responder !== target) throw new Error('Responder lost during move');
  }
}

function deliverEdge(batch, emit) {
  const [[name, event]] = batch;
  console.error('source TouchEventEmitter edge', JSON.stringify(batch));

  if (event.changedTouches.length !== 1) throw new Error('Invalid edge');

  if (
    name === 'touchStart' &&
    event.touches.length === 1 &&
    responder == null
  ) {
    measureOnGrant(
      event.target,
      () => emit(event.target, 'topTouchStart', event),
      () => {
        if (responder !== event.target) throw new Error('Missing edge grant');
        process.stdout.write('held\nend\n');
      },
    );

    return;
  }

  if (!['touchEnd', 'touchCancel'].includes(name) || event.touches.length !== 0)
    throw new Error('Invalid terminal edge');
  finishContact(batch, emit);
}

export function deliverContact(batch, emit) {
  if (batch.length === 1) return deliverEdge(batch, emit);
  const [start, down] = batch[0];
  const [finish, up] = batch.at(-1);

  if (
    start !== 'touchStart' ||
    !['touchEnd', 'touchCancel'].includes(finish) ||
    down.target !== up.target ||
    down.touches.length !== 1 ||
    up.touches.length !== 0 ||
    down.changedTouches.length !== 1 ||
    up.changedTouches.length !== 1
  )
    throw new Error('Unsupported contact sequence');
  console.error('source TouchEventEmitter', JSON.stringify(batch));
  const grant = () => emit(down.target, 'topTouchStart', down);
  const release = () => finishContact(batch, emit);

  if (batch.length > 2) measureOnGrant(down.target, grant, release);
  else {
    grant();
    release();
  }
}

function finishContact(batch, emit) {
  const [finish, up] = batch.at(-1);

  if (responder !== up.target) throw new Error('Missing grant');
  const before = pressCount;
  moveContact(batch.slice(1, -1), emit, up.target);
  emit(up.target, finish === 'touchEnd' ? 'topTouchEnd' : 'topTouchCancel', up);

  if (responder != null) throw new Error('Missing release');
  const count = pressCount - before;

  if (count > 1 || (finish === 'touchCancel' && count))
    throw new Error('Unexpected press');

  if (process.env.PROBE_LAYOUTLIB === '1')
    console.error('source Android responder presses', finish, count);

  if (batch.length !== 2 || finish === 'touchCancel')
    process.stdout.write((count ? 'pressed' : 'suppressed') + '\nend\n');
}
