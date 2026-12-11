import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import { useState, type ComponentProps, type ReactElement } from 'react';
import type { SessionBarProps } from '#features/sessions';
import type { SessionInspectorContent } from './session-inspector-content';
import { workbenchBarGroups } from './session-workbench-bar';
import { workbenchGroups } from './session-workbench-groups';
import {
  type OpenTerminal,
  workbenchRunsPage,
} from './session-workbench-run-pages';
import {
  WorkbenchOverview,
  type WorkbenchGroup,
  type WorkbenchRow,
} from './session-workbench-sheet-rows';

interface WorkbenchSheetProps {
  content: SessionInspectorContent;
  bar?: SessionBarProps;
  open: boolean;
  onOpenTerminal: OpenTerminal;
  onOpenChange: (open: boolean) => void;
}

const sheetFrame = {
  label: 'Workbench',
  detents: ['medium', 'large'],
  bottomEdge: true,
  contentScrolls: true,
} satisfies Pick<
  ComponentProps<typeof Sheet>,
  'label' | 'detents' | 'bottomEdge' | 'contentScrolls'
>;

export function SessionWorkbenchSheet({
  content,
  bar,
  onOpenTerminal,
  ...presentation
}: WorkbenchSheetProps): ReactElement {
  const [visited, setVisited] = useState<WorkbenchRow>();

  const groups = [
    ...workbenchGroups(content, {
      onVisit: setVisited,
      onOpenTerminal,
    }),
    ...workbenchBarGroups(bar, setVisited),
  ];

  return (
    <Sheet {...sheetFrame} {...presentation}>
      <Sheet.Screen name="workbench" title="Workbench">
        <WorkbenchOverview groups={groups} onVisit={setVisited} />
      </Sheet.Screen>
      {workbenchDetails(groups, visited)}
      {workbenchRunsPage(content.runs, onOpenTerminal)}
    </Sheet>
  );
}

// A live item can disappear while its detail is open, for example after detaching a pull request.
function workbenchDetails(
  groups: readonly WorkbenchGroup[],
  visited?: WorkbenchRow,
): ReactElement[] {
  const rows = groups.flatMap((group) => group.rows);
  const pages = rows.flatMap(detailScreen);

  if (!visited || rows.some((row) => row.key === visited.key)) return pages;

  return [...pages, ...detailScreen(unavailable(visited))];
}

function unavailable(row: WorkbenchRow): WorkbenchRow {
  return {
    ...row,
    page: {
      title: row.page?.title,
      onExit: row.page?.onExit,
      children: (
        <EmptyState icon="workbench" title="This item is no longer available" />
      ),
    },
  };
}

const detailScreen = ({ key, page }: WorkbenchRow): ReactElement[] =>
  page ? [<Sheet.Screen key={key} name={key} {...page} />] : [];
