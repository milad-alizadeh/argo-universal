import type {
  RunConfigurationRow,
  RunDefaultGroup,
  ShellTerminal,
} from '@repo/contracts';
import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { Icon } from '@repo/kit/primitives/content/icon';
import { List, phonesGrouped } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { useClock } from '@repo/kit/use-clock';
import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import {
  runGroupState,
  runIsActive,
  runStatusLabel,
  runStatusTone,
} from './run-status';

export const runsIcon = 'terminal';

type RunGroupControls = {
  status: RunDefaultGroup;
  onStart: () => void;
  onStop: () => void;
};

export interface WorkbenchRunsProps {
  runs: readonly RunConfigurationRow[];
  onOpen: (name: string) => void;
  onStart: (name: string) => void;
  onStop: (name: string) => void;
  defaultGroup?: RunGroupControls;
  now?: number;
  selectedRun?: string;
  simulatorRuns?: readonly string[];
  shells?: WorkbenchShells;
}

type WorkbenchShells = {
  rows: readonly ShellTerminal[];
  onOpen: (shell: ShellTerminal) => void;
  onNew?: () => void;
};

export type SessionRuns = Omit<
  WorkbenchRunsProps,
  'onOpen' | 'selectedRun' | 'shells'
> & {
  draft?: { pending: boolean; onPress: () => void };
  shells?: readonly ShellTerminal[];
  openShell?: (opened: (shell: ShellTerminal) => void) => void;
  closeShell?: (id: string) => void;
  renderShell?: (
    shell: ShellTerminal,
    visible: boolean,
    compact?: boolean,
  ) => ReactNode;
  onRestart: (name: string) => void;
  renderTerminal: (
    run: RunConfigurationRow,
    visible: boolean,
    compact?: boolean,
  ) => ReactNode;
};

type RowProps = Pick<
  WorkbenchRunsProps,
  'onOpen' | 'onStart' | 'onStop' | 'selectedRun' | 'simulatorRuns'
> & {
  run: RunConfigurationRow;
  now: number;
};

// The action and the Terminal link are separate controls on the same row.
function RunRow({
  run,
  now,
  onOpen,
  onStart,
  onStop,
  selectedRun,
  simulatorRuns,
}: RowProps): ReactElement {
  const { name, port, status } = run;
  const active = runIsActive(run);
  const label = runStatusLabel(run, now, status === 'starting');
  const detail = port === null ? label : `${label} · :${port}`;

  return (
    <ListItem
      title={name}
      subtitle={detail}
      leading={<Icon name={runsIcon} tone="muted" />}
      badge={{
        kind: 'status',
        tone: runStatusTone[status],
        pulse: status === 'starting',
      }}
      selected={selectedRun === undefined ? undefined : selectedRun === name}
      accessibilityLabel={`Open ${name} Terminal, ${detail}`}
      onPress={() => onOpen(name)}
      trailingAccessories={
        <View className="flex-row">
          {active && simulatorRuns?.includes(name) && (
            <IconButton
              accessibilityLabel={`Play ${name} in Simulator`}
              icon="play"
              variant="ghost"
              size="sm"
              onPress={() => onStart(name)}
            />
          )}
          <RunAction
            name={name}
            active={active}
            onStart={() => onStart(name)}
            onStop={() => onStop(name)}
          />
        </View>
      }
    />
  );
}

function RunAction({
  name,
  active,
  onStart,
  onStop,
}: {
  name: string;
  active: boolean;
  onStart: () => void;
  onStop: () => void;
}): ReactElement {
  return (
    <IconButton
      accessibilityLabel={active ? `Stop ${name}` : `Start ${name}`}
      icon={active ? 'stop' : 'play'}
      variant="ghost"
      size="sm"
      onPress={active ? onStop : onStart}
    />
  );
}

function GroupRow({
  status,
  runs,
  onStart,
  onStop,
}: RunGroupControls & {
  runs: readonly RunConfigurationRow[];
}): ReactElement {
  const { name, members, readyCount, url } = status;

  const { active, status: state } = runGroupState(status, runs);

  const progress = `${readyCount} of ${members.length} ready`;
  const detail = url ? `${progress} · ${url}` : progress;

  return (
    <ListItem
      title={name}
      subtitle={detail}
      multiline
      accessibilityLabel={`${name}, ${detail}`}
      leading={<StatusDot tone={runStatusTone[state]} />}
      trailingAccessories={
        <RunAction name={`${name} group`} {...{ active, onStart, onStop }} />
      }
    />
  );
}

export function WorkbenchRuns({
  runs,
  defaultGroup,
  now,
  shells,
  ...actions
}: WorkbenchRunsProps): ReactElement {
  const clock = useClock(
    runs.some(({ status }) => status === 'starting'),
    now,
  );

  return (
    <List appearance="plain" onPhones={phonesGrouped} fit>
      {defaultGroup && defaultGroup.status.members.length > 0 && (
        <GroupRow {...defaultGroup} runs={runs} />
      )}
      {runs.map((run) => (
        <RunRow key={run.name} run={run} now={clock} {...actions} />
      ))}
      {shells?.rows.map((shell) => (
        <ListItem
          key={shell.id}
          title={shell.name}
          subtitle={shell.cwd}
          leading={<Icon name="terminal" tone="muted" />}
          accessibilityLabel={`Open ${shell.name}`}
          onPress={() => shells.onOpen(shell)}
        />
      ))}
      {shells?.onNew && (
        <ListItem
          title="New Terminal"
          leading={<Icon name="terminal" />}
          onPress={shells.onNew}
        />
      )}
    </List>
  );
}
