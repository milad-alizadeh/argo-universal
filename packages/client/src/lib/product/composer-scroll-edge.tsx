import { requireNativeView } from 'expo';
import type * as React from 'react';
import { useCallback, useId, useState } from 'react';
import {
  findNodeHandle,
  Platform,
  View,
  type ViewInstance,
  type ViewProps,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useResolveClassNames } from 'uniwind';
import type { ComposerScrollRef, GlassCover } from './composer-cover';
import { sessionSurface } from './session-column';

interface ComposerEdgeViewProps extends ViewProps {
  scrollViewTag: number | null;
  composerTag: number | null;
}

// A light lead-in that hands the moving text off to the native blur.
export function ComposerFadeLeadIn(props: {
  cover: number;
  lead: number;
}): React.JSX.Element {
  const id = useId().replaceAll(':', '');
  const { backgroundColor } = useResolveClassNames(sessionSurface);
  return (
    <View
      accessibilityElementsHidden
      pointerEvents="none"
      style={{
        position: 'absolute',
        bottom: props.cover - props.lead,
        left: 0,
        right: 0,
        height: props.lead * 2,
      }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x2="0" y2="100%">
            <Stop offset="0" stopColor={backgroundColor} stopOpacity={0} />
            <Stop offset="0.5" stopColor={backgroundColor} stopOpacity={0.2} />
            <Stop offset="1" stopColor={backgroundColor} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const ComposerEdgeView =
  Platform.OS === 'ios'
    ? requireNativeView<ComposerEdgeViewProps>(
        'ArgoVoiceGlow',
        'ArgoComposerScrollEdgeView',
      )
    : null;

const hiddenAnchor = { position: 'absolute' } as const;

export function useComposerScrollEdge(
  measureComposer: GlassCover['measureComposer'],
  enabled: boolean,
): {
  anchor: React.JSX.Element | null;
  measure: GlassCover['measureComposer'];
  reportScrollView: ComposerScrollRef | undefined;
} {
  const [scrollViewTag, setScrollViewTag] = useState<number | null>(null);
  const [composerTag, setComposerTag] = useState<number | null>(null);
  const measure = useCallback(
    (view: ViewInstance | null) => {
      measureComposer(view);
      setComposerTag(view ? (findNodeHandle(view) ?? null) : null);
    },
    [measureComposer],
  );
  const reportScrollView = useCallback<ComposerScrollRef>(
    (view) => setScrollViewTag(view ? (findNodeHandle(view) ?? null) : null),
    [],
  );

  if (!enabled || !ComposerEdgeView)
    return {
      anchor: null,
      measure: measureComposer,
      reportScrollView: undefined,
    };

  return {
    anchor: (
      <ComposerEdgeView
        pointerEvents="none"
        style={hiddenAnchor}
        {...{ composerTag, scrollViewTag }}
      />
    ),
    measure,
    reportScrollView,
  };
}
