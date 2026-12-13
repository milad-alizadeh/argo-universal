import type * as React from 'react';
import { useCallback, useMemo } from 'react';
import type { SessionsListEntry } from '../sessions-list-entries';
import {
  type CollapsedProjects,
  useCollapsedProjects,
} from './sessions-list-collapsed';
import { useListEntries } from './sessions-list-entries-state';
import type { SessionsListProps } from './sessions-list-props';
import { useFadeRowsOnReorder } from './sessions-list-reorder';
import {
  type ListRowData,
  type SessionRowContext,
  sessionRowProps,
  useListRowData,
  useSessionRowContext,
} from './sessions-list-row-context';
import {
  NoSessionsYet,
  ProjectListHeading,
  type ProjectListHeadingProps,
  SessionListRow,
} from './sessions-list-rows';

type HeadingContext = Pick<
  ProjectListHeadingProps,
  'onNewSession' | 'onProjectSettings' | 'onRemoveProject'
> &
  CollapsedProjects;

function useHeadingContext(
  { onNewSession, onProjectSettings, onRemoveProject }: SessionsListProps,
  { collapsed, closing, toggleProject }: CollapsedProjects,
): HeadingContext {
  return useMemo(
    () => ({
      collapsed,
      closing,
      toggleProject,
      onNewSession,
      onProjectSettings,
      onRemoveProject,
    }),
    [
      collapsed,
      closing,
      toggleProject,
      onNewSession,
      onProjectSettings,
      onRemoveProject,
    ],
  );
}

function projectHeading(
  item: Extract<SessionsListEntry, { kind: 'project' }>,
  { collapsed, closing, toggleProject, ...actions }: HeadingContext,
): React.JSX.Element {
  return (
    <ProjectListHeading
      id={item.id}
      projectId={item.projectId}
      name={item.name}
      collapsed={collapsed.has(item.id) || closing.has(item.id)}
      onToggle={toggleProject}
      {...actions}
    />
  );
}

type EntryContext = {
  sessionContext: SessionRowContext;
  headingContext: HeadingContext;
};

function renderEntry(
  item: SessionsListEntry,
  { sessionContext, headingContext }: EntryContext,
): React.JSX.Element {
  if (item.kind === 'empty') return <NoSessionsYet />;

  if (item.kind === 'session')
    return (
      <SessionListRow
        {...sessionRowProps(item, sessionContext)}
        tree={item.tree}
      />
    );

  return projectHeading(item, headingContext);
}

export interface ListRows {
  items: SessionsListEntry[];
  extraData: ListRowData & {
    collapsed: ReadonlySet<string>;
    closing: ReadonlySet<string>;
  };
  renderItem: (item: SessionsListEntry, index: number) => React.JSX.Element;
}

// What every row draws from the list; a change to any redraws the rows.
function useExtraData(
  rows: ListRowData,
  { collapsed, closing }: CollapsedProjects,
): ListRows['extraData'] {
  return useMemo(
    () => ({ ...rows, collapsed, closing }),
    [rows, collapsed, closing],
  );
}

interface RenderInputs {
  rows: ListRowData;
  collapsedProjects: CollapsedProjects;
  animating: boolean;
}

function useRenderItem(
  props: SessionsListProps,
  { rows, collapsedProjects, animating }: RenderInputs,
): ListRows['renderItem'] {
  const { closing } = collapsedProjects;
  const motion = { animating, closing };
  const sessionContext = useSessionRowContext(props, rows, motion);
  const headingContext = useHeadingContext(props, collapsedProjects);

  return useCallback(
    (item: SessionsListEntry) =>
      renderEntry(item, { sessionContext, headingContext }),
    [sessionContext, headingContext],
  );
}

type RowInputs = RenderInputs & { entries: SessionsListEntry[] };

function useRowInputs(props: SessionsListProps): RowInputs {
  const collapsedProjects = useCollapsedProjects(props);
  const entries = useListEntries(props, collapsedProjects.collapsed);
  const animating = useFadeRowsOnReorder(entries);
  const rows = useListRowData(props);

  return { collapsedProjects, entries, animating, rows };
}

export function useListRows(props: SessionsListProps): ListRows {
  const input = useRowInputs(props);

  return {
    items: input.entries,
    extraData: useExtraData(input.rows, input.collapsedProjects),
    renderItem: useRenderItem(props, input),
  };
}
