import { VoiceGlow } from '@repo/kit/primitives/status/voice-glow';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import { View } from 'react-native';
import { composerOverlap } from './composer-cover';

// The drawn Session reports its Composer height to the background above navigation.
export const ConversationBackgroundCover = createContext<
  ((height: number) => void) | undefined
>(undefined);

export const ConversationBackgroundVisible = createContext(false);

const glowExitMs = 500;

// Keep the background mounted and the content clear through the stock exit.
export function useConversationGlowVisible(active: boolean): boolean {
  const [held, setHeld] = useState(active);

  if (active && !held) setHeld(true);

  useEffect(() => {
    if (active || !held) return;

    const release = setTimeout(() => setHeld(false), glowExitMs);

    return (): void => clearTimeout(release);
  }, [active, held]);

  return active || held;
}

export function useConversationBackgroundVisible(): boolean {
  return use(ConversationBackgroundVisible);
}

// One background for the entire desktop App. Navigators and Screens keep their own content above it.
export function ConversationBackground({
  active,
  level,
  children,
}: {
  active: boolean;
  level?: () => number;
  children: ReactNode;
}): ReactNode {
  const [cover, setCover] = useState(composerOverlap);
  const visible = useConversationGlowVisible(active);

  return (
    <ConversationBackgroundCover value={setCover}>
      <ConversationBackgroundVisible value={visible}>
        {visible && (
          <View className="absolute inset-0" pointerEvents="none">
            <VoiceGlow active={active} level={level} bottomCover={cover} />
          </View>
        )}
        {children}
      </ConversationBackgroundVisible>
    </ConversationBackgroundCover>
  );
}
