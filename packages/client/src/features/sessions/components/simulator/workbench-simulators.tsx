import { Icon } from '@repo/kit/primitives/content/icon';
import { List, phonesGrouped } from '@repo/kit/primitives/lists/list';
import { ListItem } from '@repo/kit/primitives/lists/list-item';
import type { ReactElement } from 'react';
import { runStatusTone } from '../run-status';
import {
  type SimulatorCardRow,
  simulatorStatusLabel,
} from './simulator-card-rows';

export interface WorkbenchSimulatorsProps {
  rows: readonly SimulatorCardRow[];
  onOpen: (udid: string) => void;
  // Whether the Simulator view shows now, so the open device's row reads as selected.
  shown?: boolean;
}

export const simulatorRowDetail = ({
  status,
  detail,
}: SimulatorCardRow): string =>
  [simulatorStatusLabel[status], detail].filter(Boolean).join(' · ');

// The Simulators open for the Session, drawn as the Runs card draws its Runs.
export function WorkbenchSimulators({
  rows,
  onOpen,
  shown,
}: WorkbenchSimulatorsProps): ReactElement {
  return (
    <List appearance="plain" onPhones={phonesGrouped} fit>
      {rows.map((row) => {
        const detail = simulatorRowDetail(row);

        return (
          <ListItem
            key={row.udid}
            title={row.title}
            subtitle={detail}
            leading={<Icon name={row.icon} tone="muted" />}
            badge={{
              kind: 'status',
              tone: runStatusTone[row.status],
              pulse: row.status === 'starting',
            }}
            selected={shown === undefined ? undefined : shown && row.selected}
            accessibilityLabel={`Open ${row.title} Simulator, ${detail}`}
            onPress={() => onOpen(row.udid)}
          />
        );
      })}
    </List>
  );
}
