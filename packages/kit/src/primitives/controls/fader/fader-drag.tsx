import { useContext, useEffect, useState, type ReactElement } from 'react';
import { View, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { ScrollGestureContext } from '../../../scroll-fade/scroll-gesture';
import {
  DragTracker,
  faderDragThreshold,
  type DragSource,
} from './fader-drag-tracker';

export interface DragFrameProps extends ViewProps {
  source: DragSource;
}

const slop: [number, number] = [-faderDragThreshold, faderDragThreshold];

const holdToDimMs = 200;

// Go beyond the native long-press slop so movement before the hold can only fail.
const heldSlop: [number, number] = [-16, 16];

/*
 * Along the scroll axis, a quick swipe scrolls and a hold starts dimming.
 * A Fader across that axis can recognize immediately.
 */
export function DragFrame({ source, ...frame }: DragFrameProps): ReactElement {
  const scroll = useContext(ScrollGestureContext);
  const [tracker] = useState(() => new DragTracker(source));
  const vertical = source.orientation === 'vertical';
  const sharesScrollAxis = scroll?.horizontal === !vertical;
  const activationSlop = sharesScrollAxis ? heldSlop : slop;

  useEffect(() => tracker.update(source));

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
    onUpdate: ({ translationX, translationY }) =>
      tracker.previewBy({ dx: translationX, dy: translationY }),
    onDeactivate: ({ canceled }) => tracker.finish(canceled),
  });

  return (
    <GestureDetector gesture={gesture}>
      <View {...frame} />
    </GestureDetector>
  );
}
