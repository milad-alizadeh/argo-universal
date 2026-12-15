import type { RunConfigurationRow, ShellTerminal } from '@repo/contracts';
import {
  activePreview,
  agentEntries,
  agentEntryIsActive,
  backgroundTaskIsRunning,
  runGroupState,
  runsIcon,
  runStatusLabel,
  runStatusTone,
  ScheduleList,
  schedulePreviewLimit,
  schedulePreviewValue,
  scheduleTitle,
  type SessionRuns,
  type SessionSimulator,
  showMoreLabel,
  simulatorRowMark,
} from '#features/sessions';
import { agentsFacts } from './sections/agents-facts';
import { changesFacts } from './sections/changes-facts';
import { createRunFileLabel } from './sections/runs-section';
import { schedulesSection } from './sections/schedules-section';
import { shellsFacts } from './sections/shells-facts';
import {
  openSimulator,
  openSimulators,
  simulatorsCardTitle,
  workbenchSimulatorsKey,
} from './sections/simulator-section';
import type { SessionInspectorContent } from './session-inspector-content';
import { runTabKey, shellTabKey } from './session-terminal-keys';
import {
  agentRow,
  changeRows,
  workflowRow,
  taskRow,
  type Tasks,
} from './session-workbench-details';
import { pluginGroup } from './session-workbench-plugin-group';
import {
  type OpenTerminal,
  workbenchTerminalKey,
  workbenchRunsKey,
} from './session-workbench-run-pages';
import {
  moreRow,
  type Visit,
  type WorkbenchGroup,
  type WorkbenchRow,
  WorkbenchRowList,
} from './session-workbench-sheet-rows';

interface Building {
  onVisit: Visit;
  onOpenTerminal: OpenTerminal;
}

/*
 * A phone's Workbench: one titled section per card the Workbench column draws, in its order, each holding the
 * card's content as native rows (ADR-0042). A card that previews its live items and counts the rest does the same
 * here, and the count opens the full list, so no section grows without bound.
 */
export function workbenchGroups(
  content: SessionInspectorContent,
  { onVisit, onOpenTerminal }: Building,
): WorkbenchGroup[] {
  const groups: WorkbenchGroup[] = [
    { ...changesFacts, rows: changeRows(content, onVisit) },
    agentsGroup(content, onVisit),
    tasksGroup(content, onVisit),
    ...runsGroup(content.runs, onOpenTerminal),
    ...simulatorsGroup(content.simulator),
    ...schedulesGroup(content),
    ...(content.pluginCards ?? []).map(pluginGroup),
  ];

  return groups.filter(({ rows }) => rows.some((row) => !row.hidden));
}

interface Preview<Item> {
  key: string;
  title: string;
  items: readonly Item[];
  live: (item: Item) => boolean;
  row: (item: Item) => WorkbenchRow;
}

// The live items as rows, up to the card's limit, then one row naming the rest that opens every item.
function previewGroup<Item>(
  { key, title, items, live, row }: Preview<Item>,
  onVisit: Visit,
): WorkbenchGroup {
  const { rows: previewed, more, done } = activePreview(items, live);

  // The full list draws every row; the section only the previewed ones.
  const rows = items.map((item) => ({
    ...row(item),
    hidden: !previewed.includes(item),
  }));

  if (more + done === 0) return { key, title, rows };

  const everything = {
    key: `${key}:all`,
    label: showMoreLabel({ more, done }),
    page: {
      title,
      children: (
        <WorkbenchRowList label={title} rows={rows} onVisit={onVisit} />
      ),
    },
  };

  return { key, title, rows: [...rows, everything] };
}

const agentsGroup = (
  content: SessionInspectorContent,
  onVisit: Visit,
): WorkbenchGroup =>
  previewGroup(
    {
      key: agentsFacts.key,
      title: agentsFacts.title,
      items: content.subagents ? agentEntries(content.subagents) : [],
      live: agentEntryIsActive,
      row: (entry) =>
        entry.kind === 'workflow'
          ? workflowRow(entry.workflow, content.subagents?.now)
          : agentRow(entry.subagent, content),
    },
    onVisit,
  );

const tasksPreview = (shells: Tasks): Preview<Tasks['shells'][number]> => ({
  key: shellsFacts.key,
  title: shellsFacts.title,
  items: shells.shells,
  live: backgroundTaskIsRunning,
  row: (shell) => taskRow(shell, shells),
});

const tasksGroup = (
  { shells }: SessionInspectorContent,
  onVisit: Visit,
): WorkbenchGroup =>
  shells
    ? previewGroup(tasksPreview(shells), onVisit)
    : { key: shellsFacts.key, title: shellsFacts.title, rows: [] };

// Run and shell rows select the Terminal before pushing its page.
const runRow =
  (onOpenTerminal: OpenTerminal) =>
  (run: RunConfigurationRow): WorkbenchRow => ({
    key: runTabKey(run.name),
    label: run.name,
    leading: runsIcon,
    status: {
      label: runStatusLabel(run, 0, false),
      tone: runStatusTone[run.status],
    },
    value: run.port === null ? undefined : `:${run.port}`,
    opens: workbenchTerminalKey,
    onPress: () => onOpenTerminal(runTabKey(run.name)),
  });

const terminalRow =
  (onOpenTerminal: OpenTerminal) =>
  (shell: ShellTerminal): WorkbenchRow => ({
    key: shellTabKey(shell.id),
    label: shell.name,
    leading: 'terminal',
    value: shell.cwd,
    opens: workbenchTerminalKey,
    onPress: () => onOpenTerminal(shellTabKey(shell.id)),
  });

function defaultGroupRow({ defaultGroup, runs }: SessionRuns): WorkbenchRow[] {
  if (!defaultGroup?.status.members.length) return [];

  const { name, readyCount, members } = defaultGroup.status;
  const { status } = runGroupState(defaultGroup.status, runs);

  return [
    {
      key: 'run-group',
      label: name,
      status: { label: 'Runs ready', tone: runStatusTone[status] },
      value: `${readyCount} of ${members.length}`,
      opens: workbenchRunsKey,
    },
  ];
}

const manageRuns: WorkbenchRow = {
  key: workbenchRunsKey,
  label: 'Manage Runs',
  leading: runsIcon,
  opens: workbenchRunsKey,
};

/*
 * The Runs section offers setup when the file is missing, or previews the group, Runs and Terminals.
 */
function runsGroup(
  runs: SessionRuns | undefined,
  onOpenTerminal: OpenTerminal,
): WorkbenchGroup[] {
  if (!runs) return [];

  if (runs.draft)
    return [
      {
        key: workbenchRunsKey,
        title: 'Runs',
        rows: [
          {
            key: 'draft-run-file',
            label: createRunFileLabel,
            leading: 'add',
            disabled: runs.draft.pending,
            onPress: runs.draft.onPress,
          },
        ],
      },
    ];

  if (!runs.runs.length && !runs.shells?.length) return [];

  const rows = [
    ...defaultGroupRow(runs),
    ...runs.runs.map(runRow(onOpenTerminal)),
    ...(runs.shells ?? []).map(terminalRow(onOpenTerminal)),
    manageRuns,
  ];

  return [{ key: workbenchRunsKey, title: 'Runs', rows }];
}

// Each Simulator open for the Session opens the phone's Simulator view, as the header's Simulator button does.
function simulatorsGroup(
  simulator: SessionSimulator | undefined,
): WorkbenchGroup[] {
  const open = openSimulators(simulator);

  if (!open) return simulatorFallback(simulator);

  return [
    {
      key: workbenchSimulatorsKey,
      title: simulatorsCardTitle,
      rows: open.rows.map((row) => ({
        key: `simulator:${row.udid}`,
        label: row.title,
        leadingMark: simulatorRowMark(row),
        navigate: () => openSimulator(open, row.udid),
      })),
    },
  ];
}

/*
 * A Simulator the Server offers but has not leased to this Session yet still opens from here: a phone's header has no
 * Simulator icon, so the Workbench is its only way in.
 */
function simulatorFallback(
  simulator: SessionSimulator | undefined,
): WorkbenchGroup[] {
  const show = simulator?.onShow;

  if (!simulator?.status.available || !show) return [];

  return [
    {
      key: workbenchSimulatorsKey,
      title: simulatorsCardTitle,
      rows: [{ key: 'simulator', label: openSimulatorLabel, navigate: show }],
    },
  ];
}

const openSimulatorLabel = 'Open Simulator';

type Schedules = NonNullable<SessionInspectorContent['schedules']>;

const schedulesKey = schedulesSection.key;

// The Schedules list, which manages and adds them; every row of the section opens it.
const schedulesList = (schedules: Schedules): WorkbenchRow => ({
  key: schedulesKey,
  label: schedulesSection.title,
  hidden: true,
  page: {
    title: schedulesSection.title,
    children: <ScheduleList schedules={schedules} />,
  },
});

const scheduleRow =
  (list: WorkbenchRow) =>
  (item: Schedules['items'][number]): WorkbenchRow => ({
    key: `${schedulesKey}:${item.id}`,
    label: scheduleTitle(item),
    value: item.state === 'active' ? schedulePreviewValue(item) : undefined,
    status:
      item.state === 'active'
        ? undefined
        : {
            label: schedulePreviewValue(item),
            tone: scheduleTone[item.state],
          },
    visits: list,
  });

const scheduleTone = {
  paused: 'warning',
  completed: 'done',
  expired: 'muted',
} as const;

const addScheduleRow = (visits: WorkbenchRow): WorkbenchRow => ({
  key: `${schedulesKey}:add`,
  label: 'Add Schedule',
  visits,
});

// The Schedules card: the ones it previews, then a row for the rest and one to add another.
function schedulesGroup({
  schedules,
}: SessionInspectorContent): WorkbenchGroup[] {
  if (!schedules?.items.length) return [];

  const list = schedulesList(schedules);
  const more = schedules.items.length - schedulePreviewLimit;
  const previewed = schedules.items.slice(0, schedulePreviewLimit);

  const rows = [
    list,
    ...previewed.map(scheduleRow(list)),
    ...(more > 0 ? [moreRow(schedulesKey, more, list)] : []),
    ...(schedules.canCreate ? [addScheduleRow(list)] : []),
  ];

  return [{ key: schedulesKey, title: schedulesSection.title, rows }];
}
