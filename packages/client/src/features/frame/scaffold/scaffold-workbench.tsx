import { Surface } from '@repo/kit/primitives/layout/surface';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { Platform, ScrollView, View, type ViewProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { bandWorkbench } from '#lib/product/window-band';
import { useStableContentWidth } from '../components/frame-pane/stable-content-width';
import type { ViewElement } from '../hooks/frame-slide-types';
import { useFrameSlide } from '../hooks/use-frame-offset';
import type { PartReads, ScaffoldLayout } from './use-scaffold-layout';

type WorkbenchLayout = 'workbench' | 'motion' | 'measures';

type WorkbenchLayoutReads = Pick<ScaffoldLayout, WorkbenchLayout>;

// Cards keep their Slot and mounted tree as the width budget changes their placement.
export function ScaffoldWorkbench(
  parts: PartReads<'band', WorkbenchLayout> & {
    onCardBody?: (node: ViewElement | null) => void;
  },
): ReactElement | null {
  const { scaffold, layout } = parts;
  const workbench = bandWorkbench(scaffold.band);

  if (!workbench) return null;

  if (Platform.OS === 'web') {
    return (
      <View className="flex-1" {...visibilityProps(layout.workbench.width > 0)}>
        <WorkbenchScroll
          onCardBody={parts.onCardBody}
          panelWidth={layout.workbench.width}
        >
          {workbench}
        </WorkbenchScroll>
      </View>
    );
  }

  return <WorkbenchPanel layout={layout}>{workbench}</WorkbenchPanel>;
}

type WorkbenchPanelProps = {
  layout: WorkbenchLayoutReads;
  children: ReactNode;
};

function WorkbenchPanel({
  layout,
  children,
}: WorkbenchPanelProps): ReactElement {
  return (
    <Animated.View {...useWorkbenchPlacement(layout)}>
      <WorkbenchScroll>{children}</WorkbenchScroll>
    </Animated.View>
  );
}

type PanelProps = ComponentProps<typeof Animated.View> & { inert: boolean };

// Keep the moving wrapper opaque so glass can sample the page through it.
function useWorkbenchPlacement(layout: WorkbenchLayoutReads): PanelProps {
  const placement = workbenchPlacement(layout);
  const { visible } = placement.motion;

  const { style, ...slide } = useFrameSlide({
    ...layout.motion,
    ...placement.motion,
  });

  return {
    ...slide,
    testID: 'desktop-workbench',
    className: placement.className,
    style: [placement.style, style, !visible && { opacity: 0 }],
    ...visibilityProps(visible),
  };
}

const visibilityProps = (visible: boolean): ViewProps & { inert: boolean } => ({
  pointerEvents: visible ? 'box-none' : 'none',
  accessibilityElementsHidden: !visible,
  importantForAccessibility: visible ? 'auto' : 'no-hide-descendants',
  'aria-hidden': !visible,
  inert: !visible,
});

type WorkbenchPlacement = Pick<ViewProps, 'style' | 'className'> & {
  motion: { offset: number; visible: boolean };
};

// The panel keeps a card's full width while it slides out, so its cards never reflow; only a page narrower than a card narrows it, so it never reaches under the Inspector.
function workbenchPlacement({
  workbench,
  measures,
}: WorkbenchLayoutReads): WorkbenchPlacement {
  const { offset } = workbench;
  const width = workbench.width || measures.workbenchWidth;

  return {
    className: 'absolute bottom-frame-inset',
    style: { left: offset, width, top: 0 },
    motion: {
      offset,
      visible: workbench.width > 0,
    },
  };
}

const scrollProps = {
  role: 'region',
  accessibilityLabel: 'Workbench overview',
  className: 'grow-0',
} satisfies ComponentProps<typeof ScrollView>;

/*
 * One panel holds every card, as the Inspector's does, each card a section parted from the next by a hairline.
 * It takes its cards' height up to the column's and scrolls past that: the panel fills the column only as far as its
 * cards reach, and shrinks to it once they reach further.
 */
function WorkbenchScroll({
  onCardBody,
  panelWidth,
  children,
}: {
  children: ReactNode;
  onCardBody?: (node: ViewElement | null) => void;
  panelWidth?: number;
}): ReactElement {
  // The iPad panel can cover the Feed. Give its text an opaque backing.
  const material = Platform.OS === 'ios' ? 'card' : 'glass';
  const width = useStableContentWidth(panelWidth ?? 0);

  return (
    <View pointerEvents="auto" className="max-h-full">
      <Surface kind={material} fill={Platform.OS === 'web'}>
        <View
          ref={onCardBody}
          style={{
            width: panelWidth === undefined ? undefined : width,
            opacity: Number(panelWidth !== 0),
          }}
          className="min-h-0 shrink overflow-hidden rounded-2xl"
        >
          <ScrollView {...scrollProps}>{children}</ScrollView>
        </View>
      </Surface>
    </View>
  );
}
