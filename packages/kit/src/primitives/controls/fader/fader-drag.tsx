import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { View, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { ScrollGestureContext } from '../../../scroll-fade/scroll-gesture';
import {
  DragTracker,
  faderDragThreshold,
  type DragSource,
} from './fader-drag-tracker';

interface DragFrameProps extends ViewProps {
  source: DragSource & {
    onPreview: (value: number) => void;
    onDragEnd: (value?: number) => void;
  };
}

const slop: [number, number] = [-faderDragThreshold, faderDragThreshold];

const holdToDimMs = 200;

// Go beyond the native long-press slop so movement before the hold can only fail.
const heldThreshold = 16;

const heldSlop: [number, number] = [-heldThreshold, heldThreshold];

/*
 * Along the scroll axis, a quick swipe scrolls and a hold starts dimming.
 * A Fader across that axis can recognize immediately.
 */
export function DragFrame({ source, ...frame }: DragFrameProps): ReactElement {
  const scroll = useContext(ScrollGestureContext);
  const [tracker] = useState(() => new DragTracker(source));
  const latest = useRef(source);
  const vertical = source.orientation === 'vertical';
  const sharesScrollAxis = scroll?.horizontal === !vertical;
  const activationSlop = sharesScrollAxis ? heldSlop : slop;

  useEffect(() => {
    latest.current = source;
    tracker.update(source);
  });

  const gesture = usePanGesture({
    runOnJS: true,
    enabled: !source.disabled,
    block: scroll?.gesture,
    activateAfterLongPress: sharesScrollAxis ? holdToDimMs : undefined,
    activeOffsetX: vertical ? undefined : activationSlop,
    activeOffsetY: vertical ? activationSlop : undefined,
    failOffsetX: vertical ? slop : undefined,
    failOffsetY: vertical ? undefined : slop,
    onActivate: () => tracker.begin(),
    onUpdate: ({ translationX, translationY }) => {
      const value = tracker.previewBy({ dx: translationX, dy: translationY });

      if (value !== undefined) latest.current.onPreview(value);
    },
    onDeactivate: ({ canceled }) => {
      const value = tracker.finish();

      if (value !== undefined)
        latest.current.onDragEnd(canceled ? undefined : value);
    },
  });

  return (
    <GestureDetector gesture={gesture}>
      <View {...frame} />
    </GestureDetector>
  );
}
