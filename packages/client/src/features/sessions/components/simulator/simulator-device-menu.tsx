import { Action } from '@repo/kit/primitives/actions/action';
import type { ReactElement } from 'react';
import {
  deviceIcon,
  deviceRows,
  type DeviceRow,
} from './simulator-device-rows';
import type { SessionSimulator } from './simulator-types';

// The header's title, the checked row's, and the menu its press opens.
export interface SimulatorDeviceMenu {
  title: string | undefined;
  menu: ReactElement[];
}

const deviceAction = (
  row: DeviceRow,
  onSelect: SessionSimulator['onSelect'],
): ReactElement => (
  <Action
    key={row.id}
    label={row.title}
    {...(row.detail !== undefined && { subtitle: row.detail })}
    icon={deviceIcon(row.family)}
    selected={row.selected}
    onPress={() => onSelect(row.id)}
  />
);

/*
 * The phone header's device picker: the wide window's chip's rows and second lines in its order, without its dots,
 * with the held devices in one Section and the free ones in the next. Its title is the checked row's, so the two always agree.
 */
export function simulatorDeviceMenu({
  status,
  onSelect,
}: SessionSimulator): SimulatorDeviceMenu {
  const rows = deviceRows(status);
  const firstFree = rows.findIndex(({ divided }) => divided);
  const held = firstFree === -1 ? rows : rows.slice(0, firstFree);
  const free = firstFree === -1 ? [] : rows.slice(firstFree);

  const section = (key: string, sectionRows: DeviceRow[]): ReactElement[] =>
    sectionRows.length
      ? [
          <Action.Section key={key}>
            {sectionRows.map((row) => deviceAction(row, onSelect))}
          </Action.Section>,
        ]
      : [];

  return {
    title: rows.find(({ selected }) => selected)?.title,
    menu: [...section('held', held), ...section('free', free)],
  };
}
