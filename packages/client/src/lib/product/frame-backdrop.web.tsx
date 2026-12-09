import { DistortionWave, type DistortionWaveHandle } from 'distortion-waves';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ConversationFrameContext } from './conversation-frame-context';
import { ConversationRim } from './conversation-rim.web';
import { useScreenFocused } from './navigation/navigation';

const BackdropHost = createContext<HTMLDivElement | null | undefined>(
  undefined,
);

const fadeMs = 600;

/*
 * A layer at the bottom of the window frame, under the sidebar and every pane. What a pane draws into it is not
 * cut off at the pane's edge, so the Conversation's glow can run behind the sidebar to the window's edge.
 */
export function FrameBackdrop({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const call = useContext(ConversationFrameContext);

  return (
    <BackdropHost.Provider value={host}>
      <div ref={setHost} style={fill}>
        {call && <FrameConversationRim {...call} />}
      </div>
      {children}
    </BackdropHost.Provider>
  );
}

const hangUpFadeMs = 450;

function FrameConversationRim({
  active,
  level,
  muted,
}: {
  active: boolean;
  level: () => number;
  muted: boolean;
}): ReactNode {
  const [held, setHeld] = useState(active);

  if (active && !held) setHeld(true);

  useEffect(() => {
    if (active || !held) return;

    const timer = setTimeout(() => setHeld(false), hangUpFadeMs);

    return (): void => clearTimeout(timer);
  }, [active, held]);

  if (!active && !held) return null;

  return <RimLayer active={active} level={level} muted={muted} />;
}

function RimLayer({
  active,
  level,
  muted,
}: {
  active: boolean;
  level?: () => number;
  muted?: boolean;
}): ReactNode {
  return (
    <div
      style={{
        ...fill,
        opacity: active ? 1 : 0,
        transition: `opacity ${hangUpFadeMs}ms ease-out`,
      }}
    >
      <ConversationRim level={level} focused={active} muted={muted} />
    </div>
  );
}

/*
 * Draws its children into the frame's backdrop, or in place where there is no frame, such as a story of one screen.
 * It fades in as its Session opens and keeps the canvas mounted through the fade when another page opens.
 */
export function InFrameBackdrop({
  children,
  conversation,
  fadeIn = true,
}: {
  children: ReactNode;
  conversation?: { active: boolean; level?: () => number; muted?: boolean };
  fadeIn?: boolean;
}): ReactNode {
  const host = useContext(BackdropHost);
  // Pages stay mounted behind the one in front, so only the focused page shows what it draws here.
  const focused = useScreenFocused();
  const layer = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(focused);

  if (focused && !held) setHeld(true);

  useLayoutEffect(() => {
    const shown = layer.current;

    if (!host || !shown || (focused && !fadeIn)) return;

    const fade = shown.animate(
      focused
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0 }],
      {
        duration: fadeMs,
        easing: focused ? 'ease-out' : 'ease-in',
        fill: 'forwards',
      },
    );

    if (!focused) fade.onfinish = (): void => setHeld(false);

    return (): void => fade.cancel();
  }, [host, focused, fadeIn]);

  if (host === null) return null;

  if (!host) return conversation ? <RimLayer {...conversation} /> : children;

  if (!focused && !held) return null;

  return createPortal(
    <div ref={layer} style={fill}>
      {children}
    </div>,
    host,
  );
}

const fill = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  overflow: 'hidden',
} as const;

export function ConversationStartWave(props: {
  source: DOMRectReadOnly;
  onFinish: () => void;
}): ReactNode {
  return (
    <InFrameBackdrop fadeIn={false}>
      <StartWave {...props} />
    </InFrameBackdrop>
  );
}

function StartWave({
  source,
  onFinish,
}: {
  source: DOMRectReadOnly;
  onFinish: () => void;
}): ReactNode {
  const wave = useRef<DistortionWaveHandle>(null);

  useLayoutEffect(() => {
    const handle = wave.current;
    const frame = handle?.element?.getBoundingClientRect();

    if (!handle || !frame) return;

    handle.play({
      source: {
        x: source.left - frame.left,
        y: source.top - frame.top,
        w: source.width,
        h: source.height,
      },
    });
  }, [source]);

  return (
    <DistortionWave
      ref={wave}
      type="vertical"
      capture={false}
      live={false}
      prewarm={false}
      resolution={0.33}
      waveStyle={startWaveStyle}
      style={fill}
      onFinish={onFinish}
      aria-hidden
    />
  );
}

// The demo gathers for half a second. Start needs a visible response on the press.
const startWaveStyle = { anticipation: 0.06 };
