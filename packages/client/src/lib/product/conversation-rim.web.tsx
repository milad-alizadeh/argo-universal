import { type RGB, WaveRenderer } from 'distortion-waves';
import { type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import { useCSSVariable } from 'uniwind';
import { animateRim } from './conversation-rim-animation.web';

// The rim turns the theme's deep danger red while the microphone is muted, so a muted call reads at a glance.
export function ConversationRim({
  level,
  focused,
  muted = false,
}: {
  level?: () => number;
  focused: boolean;
  muted?: boolean;
}): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const renderer = useRimRenderer(canvas);
  const readLevel = useRef(level);
  const danger = useDangerRgb();
  const mutedColour = useRef<RGB | null>(null);

  useLayoutEffect(() => {
    readLevel.current = level;
  }, [level]);

  useLayoutEffect(() => {
    mutedColour.current = muted ? danger : null;
  }, [muted, danger]);

  useLayoutEffect(() => {
    const surface = canvas.current;

    if (!surface || !dust.current || !focused) return;

    return animateRim({
      canvas: surface,
      dustCanvas: dust.current,
      renderer: () => renderer.current,
      level: () => readLevel.current?.() ?? 0,
      muted: () => mutedColour.current,
    });
  }, [focused, renderer]);

  return (
    <>
      <canvas
        ref={canvas}
        style={rimCanvas}
        data-conversation-rim=""
        data-muted={muted || undefined}
        aria-hidden
      />
      <canvas ref={dust} style={rimCanvas} aria-hidden />
    </>
  );
}

const rimCanvas = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
} as const;

const channelCount = 3;

// `--color-danger-deep` as red, green and blue; the browser paints one pixel of it, since the token is `oklch()`.
function useDangerRgb(): RGB | null {
  const danger = useCSSVariable('--color-danger-deep');

  return useMemo(() => {
    if (typeof danger !== 'string' || !CSS.supports('color', danger))
      return null;

    const context = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true });

    if (!context) return null;

    context.fillStyle = danger;
    context.fillRect(0, 0, 1, 1);

    const [red = 0, green = 0, blue = 0] = context
      .getImageData(0, 0, 1, 1)
      .data.slice(0, channelCount);

    return [red, green, blue];
  }, [danger]);
}

function useRimRenderer(
  canvas: React.RefObject<HTMLCanvasElement | null>,
): React.RefObject<WaveRenderer | null> {
  const renderer = useRef<WaveRenderer>(null);

  useLayoutEffect(() => {
    const surface = canvas.current;

    if (!surface) return;

    renderer.current = new WaveRenderer(surface, { alpha: true });

    const restore = (): void => {
      renderer.current = new WaveRenderer(surface, { alpha: true });
    };

    function retain(event: Event): void {
      event.preventDefault();
    }

    surface.addEventListener('webglcontextlost', retain);
    surface.addEventListener('webglcontextrestored', restore);

    return (): void => {
      surface.removeEventListener('webglcontextlost', retain);
      surface.removeEventListener('webglcontextrestored', restore);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [canvas]);

  return renderer;
}
