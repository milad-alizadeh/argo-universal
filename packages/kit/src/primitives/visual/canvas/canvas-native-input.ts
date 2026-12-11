import type { ComponentRef } from 'react';
import {
  PanResponder,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type View,
} from 'react-native';
import { CanvasGesture, type CanvasPointer } from './canvas-gesture';
import type { CanvasFrameProps, Point } from './canvas-props';
import { framePoint, framePointers } from './canvas-touch-points';

type FrameView = ComponentRef<typeof View>;

export class NativeCanvasInput {
  private props: CanvasFrameProps;
  private origin: Point = { x: 0, y: 0 };
  private frame: FrameView | null = null;
  private readonly gesture = new CanvasGesture();
  public readonly responder;

  public constructor(props: CanvasFrameProps) {
    this.props = props;
    this.responder = PanResponder.create(nativeEvents(this));
  }

  public update(props: CanvasFrameProps): void {
    this.props = props;
  }

  public holdFrame = (frame: FrameView | null): void => {
    this.frame = frame;
  };

  /*
   * Measuring answers a frame later, so it runs only with every finger off the screen: an origin that landed
   * mid-gesture would move the drawing under the fingers already on it.
   */
  public measure(): void {
    this.frame?.measureInWindow((x, y) => {
      this.origin = { x, y };
    });
  }

  public begin(event: GestureResponderEvent): void {
    for (const pointer of this.pointers(event))
      this.gesture.begin(pointer, this.props.view);
  }

  public move(event: GestureResponderEvent): void {
    const views = this.pointers(event).map((pointer) =>
      this.gesture.move(pointer),
    );

    const view = views.at(-1);

    if (view && this.props.camera === 'pan-zoom') this.props.onCamera(view);
  }

  public release(event: GestureResponderEvent): void {
    for (const touch of event.nativeEvent.changedTouches) {
      if (this.gesture.release(touch.identifier))
        this.props.onPress(framePoint(touch, this.origin));
    }

    // The frame may have moved since its layout, so the next gesture starts from a fresh origin.
    if (event.nativeEvent.touches.length === 0) this.measure();
  }

  public end(event: GestureResponderEvent): void {
    if (event.nativeEvent.touches.length > 0) this.release(event);
  }

  public cancel(): void {
    this.gesture.cancelAll();
  }

  public canTerminate(): boolean {
    return this.props.camera === 'fixed';
  }

  private pointers(event: GestureResponderEvent): CanvasPointer[] {
    return framePointers(event.nativeEvent.touches, this.origin);
  }
}

function nativeEvents(input: NativeCanvasInput): PanResponderCallbacks {
  return {
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => input.begin(event),
    onPanResponderStart: (event) => input.begin(event),
    onPanResponderMove: (event) => input.move(event),
    onPanResponderRelease: (event) => input.release(event),
    onPanResponderEnd: (event) => input.end(event),
    onPanResponderTerminationRequest: () => input.canTerminate(),
    onPanResponderTerminate: () => input.cancel(),
  };
}
