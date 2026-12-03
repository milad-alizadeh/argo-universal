import { useSpacing } from '@repo/kit/use-spacing';
import type { JSX, ReactNode } from 'react';
import { Dimensions, Platform, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ComposerFeedFade,
  composerOverlap,
  type ComposerFade,
} from './composer-cover';

interface CardBounds {
  height: number;
  below: number;
  stageBottom: number;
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

interface GlassSessionFade {
  fade: ComposerFade | undefined;
  bottomExtension: number;
}

export function useGlassSessionFade(
  bounds: CardBounds | undefined,
  conversation: boolean,
  panel: boolean,
): GlassSessionFade {
  const { bottom } = useSafeAreaInsets();
  const keyboardOpen = useKeyboardState((state) => state.isVisible);

  if (!bounds) return { fade: undefined, bottomExtension: 0 };

  const fade = conversation
    ? conversationFade(bounds.height, bounds.below)
    : { depth: bounds.height / 2, inset: bounds.below };

  const bottomExtension =
    keyboardOpen || panel
      ? 0
      : Math.min(
          bottom,
          Math.max(0, Dimensions.get('screen').height - bounds.stageBottom),
        );

  return { fade, bottomExtension };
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
      {/* Keep the Feed's surface fade below the sibling native glow in Fabric. */}
      <View collapsable={false} className="min-h-0 flex-1">
        {children}
      </View>
    </ComposerFeedFade.Provider>
  );
}
