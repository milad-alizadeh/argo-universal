import { leadingMarkClass } from '@repo/kit/leading-mark';
import { Icon } from '@repo/kit/primitives/content/icon';
import type { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { List, phonesGrouped } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import { TintedAvatar } from '@repo/kit/tinted-avatar';
import type { ComponentProps, ReactElement } from 'react';
import { View } from 'react-native';
import {
  type SimulatorCardRow,
  simulatorIsRunning,
  simulatorStatusLabel,
} from './simulator-card-rows';

type Mark = NonNullable<ComponentProps<typeof FieldGroup.Link>['leadingMark']>;

const markTone = (row: SimulatorCardRow): 'danger' | 'neutral' =>
  row.status === 'crashed' ? 'danger' : 'neutral';

/*
 * A phone row's mark, as a Background Task's: a running device badges its tile with the live dot, and one that is
 * shut down or could not start keeps a plain icon.
 */
export function simulatorRowMark(row: SimulatorCardRow): Mark {
  const label = simulatorStatusLabel[row.status];

  if (simulatorIsRunning(row))
    return {
      icon: row.icon,
      tone: 'neutral',
      label: 'Simulator',
      status: { tone: 'success', label },
    };

  return { icon: row.icon, tone: markTone(row), label, plain: true };
}

// The same mark on a wide window's Workbench, as `ShellMark` draws a Background Task's.
function SimulatorMark({ row }: { row: SimulatorCardRow }): ReactElement {
  if (simulatorIsRunning(row))
    return (
      <TintedAvatar
        accessibilityLabel="Simulator"
        icon={row.icon}
        tone="neutral"
        status={{
          tone: 'success',
          accessibilityLabel: simulatorStatusLabel[row.status],
        }}
      />
    );

  return (
    <View
      className={`${leadingMarkClass} shrink-0 items-center justify-center`}
    >
      <Icon name={row.icon} tone={markTone(row)} />
    </View>
  );
}

export interface WorkbenchSimulatorsProps {
  rows: readonly SimulatorCardRow[];
  onOpen: (udid: string) => void;
  // Whether the Simulator view shows now; the open device's row then reads as selected.
  viewShown: boolean;
}

// The Simulators open for the Session, drawn as the Workbench draws Background Tasks.
export function WorkbenchSimulators({
  rows,
  onOpen,
  viewShown,
}: WorkbenchSimulatorsProps): ReactElement {
  return (
    <List appearance="plain" onPhones={phonesGrouped} fit>
      {rows.map((row) => (
        <ListItem
          key={row.udid}
          title={row.title}
          subtitle={row.detail}
          leading={<SimulatorMark row={row} />}
          selected={viewShown && row.selected}
          accessibilityLabel={`Open ${row.title} Simulator, ${simulatorStatusLabel[row.status]}`}
          onPress={() => onOpen(row.udid)}
        />
      ))}
    </List>
  );
}
