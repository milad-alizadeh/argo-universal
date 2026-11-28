import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { View, type ViewProps } from 'react-native';
import {
  GestureDetector,
  GestureStateManager,
  usePanGesture,
  type GestureTouchEvent,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ScrollGestureContext } from '../../../scroll-fade/scroll-gesture';
import {
  DragTracker,
  faderDragThreshold,
  faderPress,
  type DragSource,
  type Point,
} from './fader-drag-tracker';

interface DragFrameProps extends ViewProps {
  source: DragSource & {
    onPreview: (value: number) => void;
    onDragEnd: (value?: number) => void;
  };
}

const slop: [number, number] = [-faderDragThreshold, faderDragThreshold];

interface TouchStart extends Point {
  time: number;
}

interface PressHandlers {
  down: (event: GestureTouchEvent) => void;
  move: (event: GestureTouchEvent) => void;
  end: () => void;
}

// Decide before the ScrollView begins, on the UI thread that receives the touches.
function useFaderPress(manual: boolean, vertical: boolean): PressHandlers {
  const start = useSharedValue<TouchStart | null>(null);

  return {
    down: ({ allTouches, changedTouches }) => {
      'worklet';

      const touch = allTouches[0] ?? changedTouches[0];

      if (manual && touch)
        start.set({ x: touch.absoluteX, y: touch.absoluteY, time: Date.now() });
    },
    move: ({ allTouches, handlerTag }) => {
      'worklet';

      const pressed = start.get();
      const [touch] = allTouches;

      if (!pressed || !touch) return;

      const moved = {
        dx: touch.absoluteX - pressed.x,
        dy: touch.absoluteY - pressed.y,
      };

      const choice = faderPress(moved, vertical, Date.now() - pressed.time);

      if (choice === 'wait') return;

      start.set(null);

      if (choice === 'dim') GestureStateManager.activate(handlerTag);
      else GestureStateManager.fail(handlerTag);
    },
    end: () => {
      'worklet';

      start.set(null);
    },
  };
}

interface DragCallbacks {
  begin: () => void;
  preview: (dx: number, dy: number) => void;
  finish: (canceled: boolean) => void;
}

function useDragCallbacks(source: DragFrameProps['source']): DragCallbacks {
  const [tracker] = useState(() => new DragTracker(source));
  const latest = useRef(source);

  useEffect(() => {
    latest.current = source;
    tracker.update(source);
  });

  return {
    begin: () => tracker.begin(),
    preview: (dx, dy) => {
      const value = tracker.previewBy({ dx, dy });

      if (value !== undefined) latest.current.onPreview(value);
    },
    finish: (canceled) => {
      const value = tracker.finish();

      if (value !== undefined)
        latest.current.onDragEnd(canceled ? undefined : value);
    },
  };
}

/*
 * Along the scroll axis, a quick swipe scrolls and a hold starts dimming.
 * A Fader across that axis can recognize immediately.
 */
export function DragFrame({ source, ...frame }: DragFrameProps): ReactElement {
  const scroll = useContext(ScrollGestureContext);
  const { begin, preview, finish } = useDragCallbacks(source);
  const vertical = source.orientation === 'vertical';
  const sharesScrollAxis = scroll?.horizontal === !vertical;
  const press = useFaderPress(sharesScrollAxis, vertical);

  const gesture = usePanGesture({
    enabled: !source.disabled,
    block: scroll?.gesture,
    manualActivation: sharesScrollAxis,
    activeOffsetX: vertical ? undefined : slop,
    activeOffsetY: vertical ? slop : undefined,
    failOffsetX: vertical ? slop : undefined,
    failOffsetY: vertical ? undefined : slop,
    onTouchesDown: press.down,
    onTouchesMove: press.move,
    onActivate: () => {
      'worklet';

      scheduleOnRN(begin);
    },
    onUpdate: ({ translationX, translationY }) => {
      'worklet';

      scheduleOnRN(preview, translationX, translationY);
    },
    onDeactivate: ({ canceled }) => {
      'worklet';

      scheduleOnRN(finish, canceled);
    },
    onFinalize: press.end,
  });

  return (
    <GestureDetector gesture={gesture}>
      <View {...frame} />
    </GestureDetector>
  );
}
