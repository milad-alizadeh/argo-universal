import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { zoomCamera } from './canvas-camera';
import { localPoint } from './canvas-frame-events.web';
import type { Camera, CanvasFrameProps } from './canvas-props';

const wheelRate = 0.002;

// A trackpad pinch sends many small deltas, where a mouse notch sends one large one.
const pinchRate = 0.01;

// Firefox sends a mouse notch as 3 lines, 48px, so the cutoff sits below that.
const mouseNotchDelta = 40;

const lineHeight = 16;

const fallbackPageHeight = 800;

interface WheelState {
  // The camera the next wheel event zooms from, including zoom not yet drawn.
  view: Camera;
  // The camera React last received, which the next draw starts from.
  committed: Camera;
  onCamera: CanvasFrameProps['onCamera'];
  frame: number | undefined;
}

function observeSize(
  host: HTMLDivElement,
  onSize: CanvasFrameProps['onSize'],
): () => void {
  const observer = new ResizeObserver(() =>
    onSize({ x: 0, y: 0, width: host.clientWidth, height: host.clientHeight }),
  );

  observer.observe(host);

  return () => observer.disconnect();
}

function wheelDelta(event: WheelEvent, host: HTMLDivElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE)
    return event.deltaY * lineHeight;

  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE)
    return event.deltaY * (host.clientHeight || fallbackPageHeight);

  return event.deltaY;
}

function wheelRateFor(event: WheelEvent, delta: number): number {
  const trackpadPinch = event.ctrlKey && Math.abs(delta) < mouseNotchDelta;

  return trackpadPinch ? pinchRate : wheelRate;
}

function sameCamera(a: Camera, b: Camera): boolean {
  return a.scale === b.scale && a.x === b.x && a.y === b.y;
}

// Drops a commit that has not been drawn yet, and the zoom it held.
function cancelFrame(state: WheelState): void {
  if (state.frame === undefined) return;
  cancelAnimationFrame(state.frame);
  state.frame = undefined;
  state.view = state.committed;
}

function scheduleCamera(state: WheelState): void {
  if (state.frame !== undefined) return;

  state.frame = requestAnimationFrame(() => {
    state.frame = undefined;
    state.committed = state.view;
    state.onCamera(state.view);
  });
}

function wheelCamera(
  event: WheelEvent,
  host: HTMLDivElement,
  state: WheelState,
): void {
  event.preventDefault();
  const delta = wheelDelta(event, host);

  if (delta === 0) return;

  const factor = Math.exp(-delta * wheelRateFor(event, delta));
  const next = zoomCamera(state.view, localPoint(event, host), factor);

  if (sameCamera(next, state.view)) return;

  state.view = next;
  scheduleCamera(state);
}

function observeWheel(host: HTMLDivElement, state: WheelState): () => void {
  const wheel = (event: WheelEvent): void => wheelCamera(event, host, state);
  host.addEventListener('wheel', wheel, { passive: false });

  return () => {
    host.removeEventListener('wheel', wheel);
    cancelFrame(state);
  };
}

export function useFrameSize(
  host: HTMLDivElement | null,
  onSize: CanvasFrameProps['onSize'],
): void {
  useEffect(() => {
    return host ? observeSize(host, onSize) : undefined;
  }, [host, onSize]);
}

export function useWheel(
  host: HTMLDivElement | null,
  props: CanvasFrameProps,
): void {
  const canZoom = props.camera !== 'fixed';

  const state = useRef<WheelState>({
    view: props.view,
    committed: props.view,
    onCamera: props.onCamera,
    frame: undefined,
  });

  useLayoutEffect(() => {
    state.current.onCamera = props.onCamera;

    if (props.view !== state.current.committed) {
      state.current.view = props.view;
      state.current.committed = props.view;
      cancelFrame(state.current);
    }
  }, [props.view, props.onCamera]);

  useEffect(() => {
    if (!host || !canZoom) return;

    return observeWheel(host, state.current);
  }, [host, canZoom]);
}

export function useCanvasHost(
  props: CanvasFrameProps,
): React.RefCallback<HTMLDivElement> {
  const [host, ref] = useState<HTMLDivElement | null>(null);
  useFrameSize(host, props.onSize);
  useWheel(host, props);

  return ref;
}
