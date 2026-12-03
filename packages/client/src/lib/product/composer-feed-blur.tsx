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
}

export function useComposerCardBounds(
  onComposerLayout: (event: LayoutChangeEvent) => void,
): {
  bounds: ComposerCardBounds | undefined;
  stage: React.RefObject<ViewInstance | null>;
  measure: () => void;
  attach: (view: ViewInstance | null) => void;
  reportComposer: (event: LayoutChangeEvent) => void;
} {
  const stage = useRef<ViewInstance | null>(null);
  const card = useRef<ViewInstance | null>(null);
  const [bounds, setBounds] = useState<ComposerCardBounds>();

  const measure = useCallback(() => {
    const view = card.current;
    view?.measureInWindow((_x, y, _width, height) => {
      stage.current?.measureInWindow((_left, top, _span, stageHeight) => {
        if (view !== card.current || height <= 0) return;
        const below = Math.max(0, top + stageHeight - y - height);
        setBounds((previous) =>
          previous?.height === height && previous.below === below
            ? previous
            : { height, below },
        );
      });
    });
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

  return { bounds, stage, measure, attach, reportComposer };
}

export function ComposerCardBlur(props: {
  attach: (view: ViewInstance | null) => void;
  measure: () => void;
  style: ViewProps['style'];
}): React.JSX.Element | null {
  const { borderRadius } = useResolveClassNames('rounded-sheet');

  if (!NativeComposerBlurView) return null;

  return (
    <View
      ref={props.attach}
      collapsable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      onLayout={props.measure}
      style={StyleSheet.absoluteFill}
    >
      <NativeComposerBlurView
        pointerEvents="none"
        radius={typeof borderRadius === 'number' ? borderRadius : 0}
        style={props.style}
      />
    </View>
  );
}
