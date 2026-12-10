import {
  addUserInteractionListener,
  createLiveActivity,
  type LiveActivity,
} from 'expo-widgets';
import type * as React from 'react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { DynamicColorIOS, type ColorValue } from 'react-native';
import { ScopedTheme, useCSSVariable } from 'uniwind';
import {
  liveActivityColors,
  liveActivityContent,
  liveActivityPress,
  liveActivityStep,
  liveActivityTokens,
  nextWaveSweep,
  waveSweepMs,
  type LiveActivityColors,
  type Adapt,
  type LiveActivityContent,
  type WaveSweep,
} from '../utils/conversation-live-activity-content';
import type { ConversationLiveActivityProps } from './conversation-live-activity';
import { conversationLiveActivityLayout } from './conversation-live-activity-layout';

type Content = LiveActivityContent<ColorValue>;

// The Lock Screen's colours follow the system's appearance by themselves, as the Live Activity is drawn outside the App.
const adapt: Adapt<ColorValue> = (light, dark) =>
  DynamicColorIOS({ light, dark });

const activity = createLiveActivity(
  'ArgoConversation',
  conversationLiveActivityLayout,
);

// The Live Activity on screen and what it was last given, so it is updated only when that changes.
interface Shown {
  instance: LiveActivity<Content>;
  content: Content;
}

function dismiss(instance: Shown['instance']): void {
  void instance.end('immediate').catch((error: Error): void => {
    console.error('Could not dismiss the Conversation Live Activity', error);
  });
}

function update(shown: Shown, content: Content): void {
  shown.content = content;

  void shown.instance.update(content).catch((error: Error): void => {
    console.error('Could not update the Conversation Live Activity', error);
  });
}

// The colours of the theme this is mounted in, which a `ScopedTheme` names.
function useThemeColors(): LiveActivityColors | undefined {
  const values = useCSSVariable(liveActivityTokens);

  return useMemo(() => liveActivityColors(values), [values]);
}

function useShown(
  active: boolean,
  content: Content | undefined,
): React.RefObject<Shown | null> {
  const current = useRef<Shown | null>(null);

  useEffect(() => {
    const step = liveActivityStep(current.current?.content, content, active);

    if (step === 'update' && current.current && content)
      update(current.current, content);

    if (step !== 'start' || !content) return;

    try {
      current.current = { instance: activity.start(content), content };
    } catch (error) {
      console.error('Could not start the Conversation Live Activity', error);
    }
  }, [active, content]);

  return current;
}

// The sweep the wave is on while it moves: a new one at once, then the next as each ends, and none once it stops.
function useWaveSweep(moving: boolean): WaveSweep | undefined {
  const [sweep, setSweep] = useState<WaveSweep>();

  useEffect(() => {
    if (!moving) return;

    const turn = (): void => {
      setSweep((previous) => nextWaveSweep(previous, Date.now()));
    };

    const first = setTimeout(turn, 0);
    const timer = setInterval(turn, waveSweepMs);

    return (): void => {
      clearTimeout(first);
      clearInterval(timer);
      setSweep(undefined);
    };
  }, [moving]);

  return sweep;
}

type ShownProps = ConversationLiveActivityProps & {
  light: LiveActivityColors | undefined;
};

function ShownLiveActivity({
  active,
  conversationId,
  microphoneMuted,
  end,
  toggleMicrophone,
  light,
}: ShownProps): null {
  const dark = useThemeColors();

  // A muted call's wave is still, so it runs no sweep and sends no update for one.
  const sweep = useWaveSweep(Boolean(conversationId) && !microphoneMuted);

  const content = useMemo(
    () =>
      liveActivityContent(
        { conversationId, microphoneMuted, sweep },
        { light, dark },
        adapt,
      ),
    [conversationId, microphoneMuted, sweep, light, dark],
  );

  const current = useShown(active, content);

  // The buttons run expo-widgets' `LiveActivityIntent` in the App, which hands the press on here.
  const press = useEffectEvent((target: string): void => {
    const pressed = conversationId && liveActivityPress(target, conversationId);

    if (pressed === 'end') end();

    if (pressed === 'microphone') toggleMicrophone();
  });

  useEffect(() => {
    for (const instance of activity.getInstances()) dismiss(instance);
  }, []);

  useEffect(() => {
    if (!conversationId) return;

    const subscription = addUserInteractionListener((event) =>
      press(event.target),
    );

    return (): void => {
      subscription.remove();

      if (current.current) dismiss(current.current.instance);

      current.current = null;
    };
  }, [conversationId, current]);

  return null;
}

// Reads the light theme's colours, then the dark theme's inside, for the Live Activity drawn outside the App.
function WithLightColors(
  props: ConversationLiveActivityProps,
): React.JSX.Element {
  const light = useThemeColors();

  return (
    <ScopedTheme theme="dark">
      <ShownLiveActivity {...props} light={light} />
    </ScopedTheme>
  );
}

// Reads both themes' colours for the Live Activity, whatever theme the App is in.
export function ConversationLiveActivity(
  props: ConversationLiveActivityProps,
): React.JSX.Element {
  return (
    <ScopedTheme theme="light">
      <WithLightColors {...props} />
    </ScopedTheme>
  );
}
