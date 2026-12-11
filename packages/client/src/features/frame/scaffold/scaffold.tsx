import { ScreenBackInBand } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import {
  contentFill,
  contentShiftVar,
  ContentWidthProvider,
} from '#lib/product/content-layout';
import { FramePane } from '../components/frame-pane/frame-pane';
import { useFrameOffset } from '../hooks/use-frame-offset';
import type { FrameMotion } from '../utils/frame-timing';
import {
  type PanePlacement,
  ScaffoldFrame,
  type ScaffoldParts,
  useScaffoldParts,
} from './scaffold-frame';
import type { ScaffoldProps } from './scaffold-props';
import { ScaffoldSidebarColumn } from './scaffold-sidebar';
import { usePageContentWide } from './use-page-content-wide';
import { useWindowHistory } from './window-history';

// A framed window whose band carries Back and Forward: its pages draw no Back of their own.
const useBackInBand = ({ framed }: ScaffoldParts): boolean =>
  useWindowHistory() !== null && framed;

export type { InspectorState, WorkbenchIntent } from './frame-layout';

export type { ScaffoldProps } from './scaffold-props';

export {
  ScaffoldFrame,
  type ScaffoldParts,
  useScaffoldParts,
} from './scaffold-frame';

const pagePlacement = ({ layout, framed }: ScaffoldParts): PanePlacement =>
  framed
    ? { ...layout.page, ...layout.motion }
    : { ...layout.motion, offset: 0, width: layout.width, hidden: false };

export interface ScaffoldSidebarProps {
  parts: ScaffoldParts;
  // The sidebar Slot, which the caller may draw apart from the Scaffold's props.
  sidebar: ReactNode;
}

// The same panel, filling the drawer that holds it: the drawer stacks its content in a column.
export function ScaffoldSidebar({
  parts,
  sidebar,
}: ScaffoldSidebarProps): React.JSX.Element {
  return (
    <View className="flex-1 flex-row">
      <ScaffoldSidebarColumn
        sidebar={sidebar}
        list={parts.scaffold.list}
        layout={parts.layout}
      />
    </View>
  );
}

export type ScaffoldPageProps = PropsWithChildren<{ parts: ScaffoldParts }>;

// Only a Frame moves the column aside for its Workbench.
const pageContentShift = ({ layout, framed }: ScaffoldParts): number =>
  framed ? layout.contentShift : 0;

// A hidden overflow still scrolls: the web clips instead, so focus inside the sliding content cannot scroll the page sideways.
const pageClip = `${contentFill} overflow-hidden web:overflow-clip`;

// The web page sets the shift as a custom property; the entry is built from a list so no type assertion is needed.
const contentShiftStyle = (shift: number): ViewStyle =>
  Object.fromEntries([[contentShiftVar, `${shift}px`]]);

// The column takes its place beside the Workbench at once and slides there as the Workbench shows or hides; a resize moves it at once.
function SlidingContent(
  props: PropsWithChildren<{ shift: number; motion: FrameMotion }>,
): React.JSX.Element {
  const offset = -props.shift;
  const slide = useFrameOffset({ ...props.motion, offset, visible: true });

  const shiftVar =
    Platform.OS === 'web' ? contentShiftStyle(props.shift) : undefined;

  return (
    <View className={pageClip} style={shiftVar}>
      <Animated.View className={contentFill} {...slide}>
        {props.children}
      </Animated.View>
    </View>
  );
}

function PageContent({
  parts,
  children,
}: ScaffoldPageProps): React.JSX.Element {
  const shift = pageContentShift(parts);

  return (
    <ContentWidthProvider wide={usePageContentWide(parts)} shift={shift}>
      <ScreenBackInBand value={useBackInBand(parts)}>
        <SlidingContent shift={shift} motion={parts.layout.motion}>
          {children}
        </SlidingContent>
      </ScreenBackInBand>
    </ContentWidthProvider>
  );
}

// A framed page starts under the title bar, and a tablet's under the status bar too; the window surface still runs behind them. The phone shell's pages keep their own header insets.
const pageTop = ({ framed, layout }: ScaffoldParts): ViewStyle => ({
  paddingTop: framed ? layout.safeTop + layout.panesTop : 0,
});

// A page: beside the list on a wide window, the whole window on a compact or medium one; the tree is the same at each, so the page never remounts. Its content draws wide from the column the Frame placed.
export function ScaffoldPage({
  parts,
  children,
}: ScaffoldPageProps): React.JSX.Element {
  return (
    <View className="flex-1 flex-row" style={pageTop(parts)}>
      <FramePane testID="desktop-detail" {...pagePlacement(parts)}>
        <PageContent parts={parts}>{children}</PageContent>
      </FramePane>
    </View>
  );
}

// The phone shell drills in: with no page open, the list is the page.
const shownPage = (
  framed: boolean,
  { page, list }: ScaffoldProps,
): ReactNode => (framed ? page : (page ?? list));

// The sidebar's glass beside the page, on a framed window only.
const sidebarColumn = (
  { framed, layout }: ScaffoldParts,
  { sidebar, list }: ScaffoldProps,
): ReactNode =>
  framed ? (
    <ScaffoldSidebarColumn sidebar={sidebar} list={list} layout={layout} />
  ) : null;

/*
 * Places a screen's panes for its Size class, from props only: on a compact or medium window the
 * page drills in over the list, with the Inspector as a sheet; on a wide one the sidebar and the
 * list sit beside the page, the Inspector gets its own column, and resize handles sit between the panes.
 */
export function Scaffold(props: ScaffoldProps): React.JSX.Element {
  const parts = useScaffoldParts(props);

  return (
    <ScaffoldFrame parts={parts}>
      <View className="flex-1 flex-row">
        {sidebarColumn(parts, props)}
        <ScaffoldPage parts={parts}>
          {shownPage(parts.framed, props)}
        </ScaffoldPage>
      </View>
    </ScaffoldFrame>
  );
}
