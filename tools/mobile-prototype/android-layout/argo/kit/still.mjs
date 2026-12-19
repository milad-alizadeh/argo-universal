/*
 * Reanimated, Gesture Handler and the keyboard controller at rest: no peer runs their UI thread,
 * and the window has no soft keyboard. A shared value is a plain one, a style that reads it is
 * computed again in React when it changes, and a timed change is its end value. A repeating
 * animation has no end and stops the run.
 */
const reducedMotion = process.env.PROBE_INITIAL_MOTION === 'true';

// The shared values the style being computed has read.
let reads = null;

function heldValue(first) {
  const listeners = new Set();
  let value = first;

  return {
    get() {
      reads?.add(this);

      return value;
    },
    set(next) {
      const last = value;

      value = typeof next === 'function' ? next(value) : next;

      if (Object.is(last, value)) return;
      // A callback may replace its own subscription.
      const snapshot = [...listeners];

      for (const listen of snapshot) listen();
    },
    listen(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };
}

function computed(worklet) {
  const outer = reads;

  reads = new Set();

  try {
    return { style: worklet(), read: [...reads] };
  } finally {
    reads = outer;
  }
}

// A style that renders its view again only when what it computes changes.
const animatedStyle = (React) =>
  function useAnimatedStyle(worklet) {
    const [, render] = React.useReducer((count) => count + 1, 0);
    const latest = React.useRef(null);

    latest.current = { worklet, ...computed(worklet) };

    React.useEffect(() => {
      const shown = JSON.stringify(latest.current.style);

      const check = () => {
        const { style } = computed(latest.current.worklet);

        if (JSON.stringify(style) !== shown) render();
      };

      const stops = latest.current.read.map((value) => value.listen(check));

      // A value may have moved between the render and this effect.
      check();

      return () => {
        for (const stop of stops) stop();
      };
    });

    return latest.current.style;
  };

// Who follows each scroll view's offset, by its React tag.
const scrolls = new Map();

/** Hands a scroll view's offset to what follows it, as Reanimated reads it beside React. */
export function receiveScroll(tag, { contentOffset }) {
  for (const offset of scrolls.get(tag) ?? []) offset.set(contentOffset.y);
}

function follow(tag, offset) {
  const offsets = scrolls.get(tag) ?? new Set();

  scrolls.set(tag, offsets.add(offset));

  return () => {
    offsets.delete(offset);

    if (!offsets.size) scrolls.delete(tag);
  };
}

function animatedRef() {
  return Object.assign(
    function reference(instance) {
      if (instance) reference.current = instance;

      return reference.current;
    },
    { current: null },
  );
}

const Extrapolation = {
  IDENTITY: 'identity',
  CLAMP: 'clamp',
  EXTEND: 'extend',
};

// Between two points, which is all the kit asks for; anything else stops the run.
function interpolate(...args) {
  const [value, [from, to], [start, end], type] = args;

  if (type !== Extrapolation.CLAMP) throw new Error('Only clamped values');
  const part = Math.min(1, Math.max(0, (value - from) / (to - from)));

  return start + part * (end - start);
}

function reanimated(React) {
  const useAnimatedStyle = animatedStyle(React);

  const createAnimatedComponent =
    (Component) =>
    ({ animatedProps, ...props }) =>
      React.createElement(Component, { ...props, ...animatedProps });

  const useSharedValue = (first) => React.useState(() => heldValue(first))[0];

  return {
    // The kit's loader gives its View, which is Uniwind's.
    default: { createAnimatedComponent },
    createAnimatedComponent,
    Extrapolation,
    ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
    interpolate,
    useSharedValue,
    useAnimatedStyle,
    useAnimatedProps: useAnimatedStyle,
    useAnimatedRef: () => React.useState(animatedRef)[0],
    useScrollOffset(ref) {
      const offset = useSharedValue(0);

      React.useEffect(() => {
        const tag = ref.current?.tag;

        return tag ? follow(tag, offset) : undefined;
      });

      return offset;
    },
    useReducedMotion: () => reducedMotion,
    cancelAnimation() {},
    withTiming: (value) => value,
  };
}

// Touches go to React and Android's own views alone: a List's rows do not lift to be dragged.
const gestures = {
  GestureDetector: ({ children }) => children,
  useNativeGesture: () => ({}),
  usePanGesture: () => ({}),
};

// With no soft keyboard the avoiding view is the plain View it is until one opens.
const height = heldValue(0);

const progress = heldValue(0);

// Physical pixels in the xhdpi Layoutlib window, reported as negative dp by the controller.
export function receiveImeInset(sample) {
  const [pixels, maximum] = Array.isArray(sample) ? sample : [sample, sample];
  height.set(-pixels / 2);
  progress.set(maximum ? pixels / maximum : 0);
}

const keyboard = (React, View) => ({
  KeyboardAvoidingView: ({
    behavior: _,
    keyboardVerticalOffset: __,
    ...props
  }) => React.createElement(View, props),
  useReanimatedKeyboardAnimation: () => ({
    height,
    progress,
  }),
});

/** What each of these packages supplies to rendered code. */
export const stillPackages = ({ React, View }) => ({
  'react-native-reanimated': reanimated(React),
  'react-native-gesture-handler': gestures,
  'react-native-keyboard-controller': keyboard(React, View),
});

/** The setting the phone starts with; a change while the app is open reaches only the app's own hooks. */
export const AccessibilityInfo = {
  addEventListener: () => ({ remove() {} }),
  isReduceMotionEnabled: async () => reducedMotion,
  isScreenReaderEnabled: async () => false,
};
