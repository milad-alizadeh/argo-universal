import { useSpacing } from '@repo/kit/use-spacing';
import type { JSX, ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { ComposerFeedFade, composerOverlap } from './composer-cover';
import type { ComposerFade } from './composer-fade';

interface CardBounds {
  height: number;
  below: number;
}

const gradualDepth = 0.65;

// Start softly at the Composer's top and finish halfway down its card.
function conversationFade(height: number, below: number): ComposerFade {
  return {
    inset: Math.max(below + height / 2, 0),
    depth: Math.min(height * gradualDepth, composerOverlap),
    gradual: true,
  };
}

export function useOverlapSessionFade(
  conversation: boolean,
  composerHeight: number,
  bottom: number,
): ComposerFade | undefined {
  const desktopGap = useSpacing('--spacing-4');
  const android = Platform.OS === 'android';

  if (!android && !conversation) return undefined;

  const webPadding = Platform.OS === 'web' ? desktopGap : 0;
  const padding = android ? bottom : webPadding;
  const height = Math.max(composerHeight - padding, 1);

  return conversationFade(height, composerOverlap - height);
}

export function glassSessionFade(
  bounds: CardBounds | undefined,
  conversation: boolean,
): ComposerFade | undefined {
  if (!bounds) return undefined;

  return conversation
    ? conversationFade(bounds.height, bounds.below)
    : { depth: bounds.height / 2, inset: bounds.below };
}

export function SessionFeed({
  fade,
  children,
}: {
  fade?: ComposerFade;
  children: ReactNode;
}): JSX.Element {
  return (
    <ComposerFeedFade.Provider value={fade}>
      <View collapsable={false} className="min-h-0 flex-1">
        {children}
      </View>
    </ComposerFeedFade.Provider>
  );
}
