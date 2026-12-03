import type * as React from 'react';
import { useCallback, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewProps,
} from 'react-native';
import { useResolveClassNames } from 'uniwind';
import { NativeComposerBlurView } from './composer-native-blur';

interface ComposerCardBounds {
  height: number;
  below: number;
  stageBottom: number;
}

interface ComposerCardMeasurement {
  bounds: ComposerCardBounds | undefined;
  attachStage: (view: ViewInstance | null) => void;
  measure: () => void;
  attach: (view: ViewInstance | null) => void;
  reportComposer: (event: LayoutChangeEvent) => void;
}

function readCardBounds(
  card: ViewInstance,
  stage: ViewInstance,
  publish: (bounds: ComposerCardBounds) => void,
): void {
  card.measureInWindow((...[, y, , height]) => {
    if (height <= 0) return;

    stage.measureInWindow((...[, top, , stageHeight]) => {
      const stageBottom = top + stageHeight;

      publish({
        height,
        below: Math.max(0, stageBottom - y - height),
        stageBottom,
      });
    });
  });
}

export function useComposerCardBounds(
  onComposerLayout: (event: LayoutChangeEvent) => void,
): ComposerCardMeasurement {
  const stage = useRef<ViewInstance | null>(null);
  const card = useRef<ViewInstance | null>(null);
  const [bounds, setBounds] = useState<ComposerCardBounds>();

  const measure = useCallback(() => {
    const view = card.current;
    const container = stage.current;

    if (!view || !container) return;

    readCardBounds(view, container, (next) => {
      if (view !== card.current) return;

      setBounds((previous) =>
        previous?.height === next.height &&
        previous.below === next.below &&
        previous.stageBottom === next.stageBottom
          ? previous
          : next,
      );
    });
  }, []);

  const attachStage = useCallback((view: ViewInstance | null) => {
    stage.current = view;
  }, []);

  const attach = useCallback(
    (view: ViewInstance | null) => {
      card.current = view;

      if (view) measure();
      else setBounds(undefined);
    },
    [measure],
  );

  const reportComposer = (event: LayoutChangeEvent): void => {
    onComposerLayout(event);
    measure();
  };

  return { bounds, attachStage, measure, attach, reportComposer };
}

interface ComposerCardBlurProps {
  ref: (view: ViewInstance | null) => void;
  measure: () => void;
  style: ViewProps['style'];
}

export function ComposerCardBlur({
  ref,
  measure,
  style,
}: ComposerCardBlurProps): React.JSX.Element | null {
  const { borderRadius } = useResolveClassNames('rounded-sheet');

  if (!NativeComposerBlurView) return null;

  return (
    <View
      ref={ref}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      onLayout={() => measure()}
      style={StyleSheet.absoluteFill}
    >
      <NativeComposerBlurView
        pointerEvents="none"
        radius={typeof borderRadius === 'number' ? borderRadius : 0}
        style={style}
      />
    </View>
  );
}
