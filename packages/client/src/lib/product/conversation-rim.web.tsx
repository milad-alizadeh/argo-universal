import { WaveRenderer } from 'distortion-waves';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { animateRim } from './conversation-rim-animation.web';

export function ConversationRim({
  level,
  focused,
}: {
  level?: () => number;
  focused: boolean;
}): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const renderer = useRimRenderer(canvas);
  const readLevel = useRef(level);

  useLayoutEffect(() => {
    readLevel.current = level;
  }, [level]);

  useLayoutEffect(() => {
    const surface = canvas.current;

    if (!surface || !dust.current || !focused) return;

    return animateRim({
      canvas: surface,
      dustCanvas: dust.current,
      renderer: () => renderer.current,
      level: () => readLevel.current?.() ?? 0,
    });
  }, [focused, renderer]);

  return (
    <>
      <canvas
        ref={canvas}
        style={rimCanvas}
        data-conversation-rim=""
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
