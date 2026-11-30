type Viewport = { width: number; height: number };

type Insets = { top: number; bottom: number };

type WindowMetrics = { frame: Viewport; insets: Insets };

interface FittedViewport {
  window: Viewport;
  frame: Pick<Viewport, 'height'>;
  insets: Insets;
  initial: WindowMetrics | null;
  android: boolean;
}

// Material's default drag handle takes 48 dp above the hosted body.
const materialHandleHeight = 48;

export function fittedSheetHeight(props: FittedViewport): number {
  const handle = props.android ? materialHandleHeight : 0;

  return Math.max(0, safeViewportHeight(props) - handle);
}

/*
 * A nested provider can report zero insets when its own frame sits inside the safe area.
 * Use window insets when they are available for the current orientation.
 */
function safeViewportHeight({
  window,
  frame,
  insets,
  initial,
}: FittedViewport): number {
  if (
    initial?.frame.width === window.width &&
    initial.frame.height === window.height
  ) {
    return (
      window.height -
      Math.max(insets.top, initial.insets.top) -
      Math.max(insets.bottom, initial.insets.bottom)
    );
  }

  return (
    Math.min(window.height, frame.height || window.height) -
    insets.top -
    insets.bottom
  );
}
