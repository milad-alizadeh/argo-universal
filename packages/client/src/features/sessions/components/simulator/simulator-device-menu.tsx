import { Action } from '@repo/kit/primitives/actions/action';
import type { ReactElement } from 'react';
import { deviceRows, type DeviceRow } from './simulator-device-rows';
import type { SessionSimulator } from './simulator-types';

// The header's title, the checked row's, and the menu its press opens.
export interface SimulatorDeviceMenu {
  title: string | undefined;
  menu: ReactElement[];
}

const choice = (
  row: DeviceRow,
  onSelect: SessionSimulator['onSelect'],
): ReactElement => (
  <Action
    key={row.id}
    label={row.title}
    {...(row.detail !== undefined && { subtitle: row.detail })}
    icon={row.family === 'ipad' ? 'ipad' : 'phone'}
    selected={row.selected}
    onPress={() => onSelect(row.id)}
  />
);

/*
 * The phone header's device picker: the rows the wide window's chip lists, in its order, with the held devices in one
 * Section and the free ones in the next. Its title is the checked row's, so the two always agree.
 */
export function simulatorDeviceMenu({
  status,
  onSelect,
}: SessionSimulator): SimulatorDeviceMenu {
  const rows = deviceRows(status);
  const split = rows.findIndex(({ divided }) => divided);
  const held = split === -1 ? rows : rows.slice(0, split);
  const free = split === -1 ? [] : rows.slice(split);

  const section = (key: string, part: DeviceRow[]): ReactElement[] =>
    part.length
      ? [
          <Action.Section key={key}>
            {part.map((row) => choice(row, onSelect))}
          </Action.Section>,
        ]
      : [];

  return {
    title: rows.find(({ selected }) => selected)?.title,
    menu: [...section('held', held), ...section('free', free)],
  };
}
