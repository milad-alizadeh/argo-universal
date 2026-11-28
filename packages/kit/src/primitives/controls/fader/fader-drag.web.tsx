import { useEffect, useState, type ReactElement } from 'react';
import { View, type PointerEvent, type ViewProps } from 'react-native';
import { DragTracker, type DragSource, type Point } from './fader-drag-tracker';

interface DragFrameProps extends ViewProps {
  source: DragSource & { onDrag: (value: number) => void };
}

const pointOf = ({ nativeEvent }: PointerEvent): Point => ({
  x: nativeEvent.clientX,
  y: nativeEvent.clientY,
});

// The element is a DOM node on the web; the pointer is captured so a drag that leaves it keeps going.
function capture(event: PointerEvent): void {
  const { currentTarget } = event;

  if (typeof currentTarget !== 'number')
    currentTarget.setPointerCapture(event.nativeEvent.pointerId);
}

const handlersFor = (
  tracker: DragTracker,
  onDrag: (value: number) => void,
): ViewProps => ({
  onPointerDown: (event) => tracker.down(pointOf(event)),
  onPointerMove: (event) => {
    if (tracker.move(pointOf(event), onDrag)) capture(event);
  },
  onPointerUp: () => tracker.up(),
  onPointerCancel: () => tracker.up(),
});

/*
 * The web: pointer events, so a mouse and a finger share one path. The pointer is captured only once it has moved along
 * the surface, so a click on the content over it is still a click.
 */
export function DragFrame({ source, ...frame }: DragFrameProps): ReactElement {
  const [tracker] = useState(() => new DragTracker(source));
  useEffect(() => tracker.update(source));

  return <View {...frame} {...handlersFor(tracker, source.onDrag)} />;
}
