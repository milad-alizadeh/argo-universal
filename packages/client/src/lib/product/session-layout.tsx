import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import {
  VoiceGlow,
  type VoiceGlowProps,
} from '@repo/kit/primitives/status/voice-glow';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type LayoutChangeEvent, Platform, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type GlassCover,
  ComposerCover,
  ComposerFeedBlur,
  GlassCoverProvider,
  composerOverlap,
  useGlassBarSpace,
  useGlassComposer,
  useGlassCover,
} from './composer-cover';
import { ComposerCardBlur, useComposerCardBounds } from './composer-feed-blur';
import { type DroppedFiles, FileDropPane } from './file-drop/file-drop-pane';
import { InFrameBackdrop } from './frame-backdrop';
import { GlassComposer } from './glass-composer';
import { KeyboardAvoidingContent, Screen } from './screen/screen';
import { ComposerColumn, sessionSurface } from './session-column';
import {
  SessionFeed,
  useGlassSessionFade,
  useOverlapSessionFade,
} from './session-feed-fade';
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
  const showGlow = useGlowVisible(props.conversation !== undefined);

  return useGlassComposer() ? (
    <GlassComposerLayout {...props} showGlow={showGlow} />
  ) : (
    <OverlapComposerLayout {...props} showGlow={showGlow} />
  );
}

const drawsGlowOverFeed = Platform.OS === 'ios';

const android = Platform.OS === 'android';

const anchorsGlowToComposer = drawsGlowOverFeed || android;

type ComposerLayoutProps = SessionLayoutProps & { showGlow: boolean };

// Keep the glow mounted through its exit animation.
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
  bottomExtension?: number;
};

function SessionGlow({
  conversation,
  cover,
  bottomExtension,
}: SessionGlowProps): React.JSX.Element {
  return (
    <InFrameBackdrop
      conversation={{
        active: conversation !== undefined,
        level: conversation?.level,
      }}
    >
      {Platform.OS !== 'web' && (
        <VoiceGlow
          active={conversation !== undefined}
          bottomCover={cover}
          bottomExtension={bottomExtension}
        />
      )}
    </InFrameBackdrop>
  );
}

const overlapComposerStyle = { marginTop: -composerOverlap };

// Wide, the Frame already paints this surface, so the container lets it show.
const overlapSurface = cn(sessionSurface, 'wide:bg-transparent');

const bottomEdge = ['bottom'] as const;

// The Composer overlaps the Feed's end, where the Feed fades out.
function OverlapComposerLayout(props: ComposerLayoutProps): React.JSX.Element {
  const { bottom } = useSafeAreaInsets();
  const [composerHeight, setComposerHeight] = useState(composerOverlap);

  const measure = (event: LayoutChangeEvent): void =>
    setComposerHeight(event.nativeEvent.layout.height);

  return (
    <Screen
      testID="session-layout"
      edges={android ? [] : bottomEdge}
      className={overlapSurface}
      background={
        props.showGlow &&
        !anchorsGlowToComposer && (
          <SessionGlow
            conversation={props.conversation}
            cover={composerHeight + bottom}
          />
        )
      }
    >
      {props.header}
      <OverlapContent
        {...props}
        bottom={bottom}
        composerHeight={composerHeight}
        onComposerLayout={measure}
      />
    </Screen>
  );
}

type OverlapPaneProps = ComposerLayoutProps & {
  bottom: number;
  composerHeight: number;
  onComposerLayout: (event: LayoutChangeEvent) => void;
};

// A filled Composer hides the Feed and takes its height; the Feed stays mounted, so it keeps its place.
function OverlapContent(props: OverlapPaneProps): React.JSX.Element {
  const [filled, setFilled] = useState(false);
  const fill = useMemo(() => ({ filled, setFilled }), [filled]);
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  // The Screen holds the bottom safe area clear, and the keyboard opens over it.

  return (
    <SessionFillProvider value={fill}>
      <KeyboardAvoidingContent inset={android ? 0 : props.bottom}>
        <ComposerCover.Provider value={composerOverlap}>
          <OverlapPane
            {...props}
            bottom={android && keyboardOpen ? 0 : props.bottom}
          />
        </ComposerCover.Provider>
        {props.panel}
      </KeyboardAvoidingContent>
    </SessionFillProvider>
  );
}

// The Feed and the Composer, one drop target for files.
function OverlapPane(props: OverlapPaneProps): React.JSX.Element {
  const { filled } = useSessionFill();

  const fade = useOverlapSessionFade(
    props.conversation !== undefined,
    props.composerHeight,
    props.bottom,
  );

  return (
    <FileDropPane
      feed={<SessionFeed fade={fade}>{props.feed}</SessionFeed>}
      hideFeed={filled}
      onDropFiles={props.onDropFiles}
    >
      {anchorsGlowToComposer && props.showGlow && (
        <SessionGlow
          conversation={props.conversation}
          cover={props.composerHeight}
          bottomExtension={android ? 0 : props.bottom}
        />
      )}
      <OverlapComposer
        onLayout={props.onComposerLayout}
        bottomPadding={android ? props.bottom : 0}
      >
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
  bottomPadding: number;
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
      style={[
        filled ? undefined : overlapComposerStyle,
        props.bottomPadding > 0
          ? { paddingBottom: props.bottomPadding }
          : undefined,
      ]}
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
        !drawsGlowOverFeed &&
        props.showGlow && (
          <SessionGlow conversation={props.conversation} cover={glass.cover} />
        )
      }
    >
      {props.header}
      <KeyboardAvoidingContent>
        <GlassComposerStage {...props} top={top} glass={glass} />
        {props.panel}
      </KeyboardAvoidingContent>
    </Screen>
  );
}

const composerBlurStyle = {
  position: 'absolute',
  top: '50%',
  bottom: 0,
  left: 0,
  right: 0,
} as const;

const conversationBlurStyle = {
  ...composerBlurStyle,
  top: 0,
  bottom: '50%',
} as const;

// Its own box, so the Composer laid over its end stays above the keyboard's padding.
function GlassComposerStage(
  props: ComposerLayoutProps & { glass: GlassCover; top: number },
): React.JSX.Element {
  const { bounds, attachStage, measure, attach, reportComposer } =
    useComposerCardBounds(props.glass.onComposerLayout);

  const { fade, bottomExtension } = useGlassSessionFade(
    bounds,
    props.conversation !== undefined,
    props.panel != null,
  );

  return (
    <View
      ref={attachStage}
      onLayout={() => measure()}
      className="relative min-h-0 flex-1"
    >
      <GlassCoverProvider cover={props.glass.cover}>
        <ComposerFeedBlur.Provider
          value={
            drawsGlowOverFeed && props.composer != null ? (
              <ComposerCardBlur
                ref={attach}
                measure={measure}
                style={
                  props.conversation ? conversationBlurStyle : composerBlurStyle
                }
              />
            ) : null
          }
        >
          <SessionFeed fade={fade}>{props.feed}</SessionFeed>
          {drawsGlowOverFeed && props.showGlow && (
            <SessionGlow
              conversation={props.conversation}
              cover={props.glass.cover}
              bottomExtension={bottomExtension}
            />
          )}
          <GlassComposer
            top={props.top}
            measure={props.glass.measureComposer}
            onLayout={reportComposer}
          >
            {props.composer}
          </GlassComposer>
        </ComposerFeedBlur.Provider>
      </GlassCoverProvider>
    </View>
  );
}
