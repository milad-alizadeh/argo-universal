import { useCallback } from 'react';
import type { ScrollViewInstance } from 'react-native';
import {
  type AnimatedRef,
  type SharedValue,
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
} from 'react-native-reanimated';
import type { ScrollFadeTracking } from './scroll-fade-options';

function useAttach(
  scrollView: AnimatedRef<ScrollViewInstance>,
): (instance: ScrollViewInstance | null) => void {
  return useCallback(
    (instance: ScrollViewInstance | null) => {
      if (instance) scrollView(instance);
    },
    [scrollView],
  );
}

interface ContentLength {
  content: SharedValue<number>;
  onContentSizeChange: (width: number, height: number) => void;
}

// The content's height: only a vertical scroll view fades.
function useContentLength(): ContentLength {
  const content = useSharedValue(0);

  const onContentSizeChange = useCallback(
    (_width: number, height: number) => content.set(height),
    [content],
  );

  return { content, onContentSizeChange };
}

// Follows a scroll view's offset on the UI thread, and its content length as it changes, so scrolling never renders React.
export function useScrollFadeTracking(): Required<ScrollFadeTracking> {
  const scrollView = useAnimatedRef<ScrollViewInstance>();
  const offset = useScrollOffset(scrollView);
  const viewport = useSharedValue(0);
  const { content, onContentSizeChange } = useContentLength();

  return {
    attachScrollView: useAttach(scrollView),
    onContentSizeChange,
    metrics: { offset, content, viewport },
  };
}
