import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import { Portal } from '@repo/kit/primitives/overlays/portal';
import {
  VoiceGlow,
  type VoiceGlowProps,
  voiceGlowFadeHeight,
} from '@repo/kit/primitives/status/voice-glow';
import { useDrawnPage } from '@repo/kit/use-shown-page';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import {
  type ReactNode,
  use,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { type LayoutChangeEvent, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type GlassCover,
  ComposerCover,
  GlassCoverProvider,
  composerOverlap,
  useGlassBarSpace,
  useGlassComposer,
  useGlassCover,
} from './composer-cover';
import { type DroppedFiles, FileDropPane } from './file-drop/file-drop-pane';
import { FrameBackgroundPlace } from './frame-background';
import { GlassComposer } from './glass-composer';
import { KeyboardAvoidingContent, Screen } from './screen/screen';
import { ComposerColumn, sessionSurface } from './session-column';
import {
  filledClass,
  SessionFillProvider,
  useSessionFill,
} from './session-fill';

export interface SessionLayoutProps {
  // Draws nothing itself: the Session's Screen header is the band's on a wide window and the stack's on a phone, and what this holds only claims the band's Workbench.
  header: ReactNode;
  // Full pane width, so it scrolls from anywhere in the pane; its rows sit in SessionColumns.
  feed: ReactNode;
  composer: ReactNode;
  // Present while the Session's Conversation is open.
  conversation?: Pick<VoiceGlowProps, 'level'>;
  // Under the Composer at full pane width, such as a sign-in terminal; a phone presents it as a sheet.
  panel?: ReactNode;
  // Files dropped anywhere on the pane below the header, Composer included, attach to the draft; without it, nothing accepts them.
  onDropFiles?: (dropped: DroppedFiles) => void;
}

// One Session in one container on one surface: the header at the top, the Composer pinned to the bottom, and the Feed filling and scrolling between them.
export function SessionLayout(props: SessionLayoutProps): React.JSX.Element {
  const glowClearance = useGlowVisible(props.conversation !== undefined)
    ? voiceGlowFadeHeight
    : 0;

  return useGlassComposer() ? (
    <GlassComposerLayout {...props} glowClearance={glowClearance} />
  ) : (
    <OverlapComposerLayout {...props} glowClearance={glowClearance} />
  );
}

type ComposerLayoutProps = SessionLayoutProps & { glowClearance: number };

// Keep the background mounted and Feed rows clear through the stock exit.
const glowExitMs = 500;

function useGlowVisible(active: boolean): boolean {
  const [held, setHeld] = useState(active);

  if (active && !held) setHeld(true);

  useEffect(() => {
    if (active || !held) return;

    const release = setTimeout(() => setHeld(false), glowExitMs);

    return (): void => clearTimeout(release);
  }, [active, held]);

  return active || held;
}

type SessionGlowProps = Pick<SessionLayoutProps, 'conversation'> & {
  cover: number;
};

function SessionGlow({
  conversation,
  cover,
}: SessionGlowProps): React.JSX.Element {
  return (
    <VoiceGlow
      active={conversation !== undefined}
      {...(Platform.OS === 'web' && { level: conversation?.level })}
      bottomCover={cover}
    />
  );
}

function FrameGlow({
  host,
  ...props
}: SessionGlowProps & { host: string }): React.JSX.Element | null {
  const drawn = useDrawnPage();
  const name = useId();

  return drawn ? (
    <Portal hostName={host} name={name}>
      <SessionGlow {...props} />
    </Portal>
  ) : null;
}

const overlapComposerStyle = { marginTop: -composerOverlap };

// Wide, the Frame already paints this surface, so the container lets it show.
const overlapSurface = cn(sessionSurface, 'wide:bg-transparent');

const bottomEdge = ['bottom'] as const;

// The Composer overlaps the Feed's end, where the Feed fades out.
function OverlapComposerLayout(props: ComposerLayoutProps): React.JSX.Element {
  const { bottom } = useSafeAreaInsets();
  const [composerHeight, setComposerHeight] = useState(composerOverlap);
  const host = use(FrameBackgroundPlace);

  const glow = {
    conversation: props.conversation,
    cover: composerHeight + bottom,
  };

  const visible = props.glowClearance > 0;

  const measure = (event: LayoutChangeEvent): void =>
    setComposerHeight(event.nativeEvent.layout.height);

  return (
    <Screen
      testID="session-layout"
      edges={bottomEdge}
      className={cn(overlapSurface, host && visible && 'bg-transparent')}
      background={visible && !host && <SessionGlow {...glow} />}
    >
      {visible && host && <FrameGlow host={host} {...glow} />}
      {props.header}
      <OverlapContent {...props} bottom={bottom} onComposerLayout={measure} />
    </Screen>
  );
}

type OverlapPaneProps = ComposerLayoutProps & {
  onComposerLayout: (event: LayoutChangeEvent) => void;
};

// A filled Composer hides the Feed and takes its height; the Feed stays mounted, so it keeps its place.
function OverlapContent(
  props: OverlapPaneProps & { bottom: number },
): React.JSX.Element {
  const [filled, setFilled] = useState(false);
  const fill = useMemo(() => ({ filled, setFilled }), [filled]);
  // The Screen holds the bottom safe area clear, and the keyboard opens over it.

  return (
    <SessionFillProvider value={fill}>
      <KeyboardAvoidingContent inset={props.bottom}>
        <ComposerCover.Provider value={composerOverlap + props.glowClearance}>
          <OverlapPane {...props} />
        </ComposerCover.Provider>
        {props.panel}
      </KeyboardAvoidingContent>
    </SessionFillProvider>
  );
}

// The Feed and the Composer, one drop target for files.
function OverlapPane(props: OverlapPaneProps): React.JSX.Element {
  const { filled } = useSessionFill();

  return (
    <FileDropPane
      feed={props.feed}
      hideFeed={filled}
      onDropFiles={props.onDropFiles}
    >
      <OverlapComposer onLayout={props.onComposerLayout}>
        {props.composer}
      </OverlapComposer>
    </FileDropPane>
  );
}

/*
 * A window has no home indicator to lift the Composer off its bottom edge, so on the web and desktop at every width,
 * and on a wide tablet, the Composer keeps the column's side gap below it too.
 */
const composerBottomGap = 'web:pb-4 wide:pb-4';

function OverlapComposer(props: {
  children: ReactNode;
  onLayout: (event: LayoutChangeEvent) => void;
}): React.JSX.Element {
  const { filled } = useSessionFill();

  return (
    <View
      className={cn(
        'relative z-10 min-h-0 shrink',
        composerBottomGap,
        filled && `${filledClass} pt-4`,
      )}
      onLayout={props.onLayout}
      style={filled ? undefined : overlapComposerStyle}
    >
      <ComposerColumn fill={filled}>{props.children}</ComposerColumn>
    </View>
  );
}

// The Feed runs to the screen's bottom edge behind the glass Composer, which keeps the stock glass bars' space below it until the keyboard opens.
function GlassComposerLayout(props: ComposerLayoutProps): React.JSX.Element {
  const top = useFloatingHeaderHeight();
  const glass = useGlassCover(useGlassBarSpace());

  return (
    <Screen
      testID="session-layout"
      edges={[]}
      className={sessionSurface}
      background={
        props.glowClearance > 0 && (
          <SessionGlow conversation={props.conversation} cover={glass.cover} />
        )
      }
    >
      {props.header}
      <KeyboardAvoidingContent>
        <GlassComposerStage
          {...props}
          top={top}
          glass={glass}
          clearance={props.glowClearance}
        />
        {props.panel}
      </KeyboardAvoidingContent>
    </Screen>
  );
}

type SessionStageProps = Pick<SessionLayoutProps, 'feed' | 'composer'> & {
  // How far down the stage a floating header still reaches.
  top: number;
};

function StageComposer(
  props: SessionStageProps & { glass: GlassCover },
): React.JSX.Element {
  return (
    <GlassComposer
      top={props.top}
      measure={props.glass.measureComposer}
      onLayout={props.glass.onComposerLayout}
    >
      {props.composer}
    </GlassComposer>
  );
}

// Its own box, so the Composer laid over its end stays above the keyboard's padding.
function GlassComposerStage(
  props: SessionStageProps & { glass: GlassCover; clearance: number },
): React.JSX.Element {
  return (
    <View className="relative min-h-0 flex-1">
      <GlassCoverProvider cover={props.glass.cover + props.clearance}>
        {props.feed}
        <StageComposer {...props} />
      </GlassCoverProvider>
    </View>
  );
}
