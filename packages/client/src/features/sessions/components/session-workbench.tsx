import { ListPlaceContext } from '@repo/kit/list-place';
import { type CardProps, CardSection } from '@repo/kit/primitives/layout/card';
import type { ReactElement, ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { WorkbenchColumn, type WorkbenchColumnCard } from './workbench-column';

// A Section's Workbench card: its summary, the footer under it, and what pressing its body opens.
export interface WorkbenchSection {
  key: string;
  title: string;
  summary: ReactNode;
  trailing?: ReactNode;
  footer?: ReactNode;
  // Absent where the summary's own rows carry the presses.
  onOpen?: () => void;
  // A Plugin's own content, not rows: it has no row inset to give back.
  noRows?: boolean;
  // What pressing the body is spoken as, where it opens something other than the Section's overview.
  openLabel?: string;
}

// What a Session gives its Workbench: the cards its Sections draw, in order, and the band's button that opens the Inspector.
export interface SessionWorkbench {
  sections: readonly WorkbenchSection[];
  onOpenInspector: () => void;
}

const sectionCard = (section: WorkbenchSection): WorkbenchColumnCard => ({
  id: section.key,
  label: section.title,
  render: (handle) => <SectionCard section={section} handle={handle} />,
});

export function SessionWorkbenchColumn({
  sections,
}: Pick<SessionWorkbench, 'sections'>): ReactElement {
  return <WorkbenchColumn cards={sections.map(sectionCard)} />;
}

interface SectionCardProps {
  section: WorkbenchSection;
  handle: ReactNode;
}

// Every Section's card collapses, and starts open; the Workbench's one panel draws the surface they share.
const cardProps = ({ section, handle }: SectionCardProps): CardProps => ({
  density: 'compact',
  collapsible: true,
  defaultOpen: true,
  title: section.title,
  actions: handle,
  footer: section.footer && (
    <RowsEdge section={section}>{section.footer}</RowsEdge>
  ),
});

// Rows carry 4 of their own beside their hover tile; pulling them out puts their text on the title's edge.
function RowsEdge({
  section,
  children,
}: {
  section: WorkbenchSection;
  children: ReactNode;
}): ReactNode {
  if (section.noRows) return children;

  return (
    <ListPlaceContext value="workbench">
      <View className="-mx-1">{children}</View>
    </ListPlaceContext>
  );
}

// A text Button keeps 12 beside its label; RowsEdge gives back 4, this the other 8, so its icon sits on the title's edge.
export function WorkbenchTextAction({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return <View className="-ms-2 self-start">{children}</View>;
}

function SectionCard(props: SectionCardProps): ReactElement {
  return (
    <View testID={`workbench-${props.section.key}`}>
      <CardSection {...cardProps(props)}>
        <SectionSummary section={props.section} />
      </CardSection>
    </View>
  );
}

/*
 * A long press on a row inside the body belongs to that row's context menu. Pressable skips `onPress` after a long
 * press it has a handler for, so the release never opens the card's tab as well.
 */
const ignoreLongPress = (): void => {};

const openProps = (
  { title, openLabel }: WorkbenchSection,
  onOpen: () => void,
) =>
  ({
    role: 'button',
    accessibilityLabel: openLabel ?? `Open ${title} overview`,
    onPress: onOpen,
    onLongPress: ignoreLongPress,
  }) as const;

function SectionSummary({
  section,
}: Pick<SectionCardProps, 'section'>): ReactNode {
  const body = <SectionBody section={section} />;

  if (!section.trailing) return body;

  return (
    <View className="flex-row items-center gap-2">
      <View className="min-w-0 flex-1">{body}</View>
      <View className="shrink-0">{section.trailing}</View>
    </View>
  );
}

function SectionBody({
  section,
}: Pick<SectionCardProps, 'section'>): ReactNode {
  const summary = <RowsEdge section={section}>{section.summary}</RowsEdge>;

  if (!section.onOpen) return summary;

  return (
    <Pressable {...openProps(section, section.onOpen)}>{summary}</Pressable>
  );
}
