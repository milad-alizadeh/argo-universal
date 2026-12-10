import { describe, expect, it } from 'vitest';
import {
  ownServerId,
  ownServerName,
  type ServerScope,
} from '#lib/product/server-scope';
import { settingsRows } from './settings-list/settings-list-data';
import { readySettings } from './settings-list/settings-list-view-fixtures';
import { describeSettingsServer } from './settings-server';

const own: ServerScope = {
  id: ownServerId,
  name: ownServerName,
  serverDevice: true,
};

const macMini: ServerScope = {
  id: 'mac-mini',
  name: 'Mac mini',
  serverDevice: false,
};

// The labels of the wide Settings list for a Device looking at `server`.
const listWideLabels = (
  server: ServerScope,
  runsOwnServer: boolean,
): string[] =>
  settingsRows(
    {
      ...readySettings,
      ...describeSettingsServer(server, runsOwnServer),
      onSelect: () => {},
      onThemeChange: () => {},
    },
    true,
  ).map((row) => row.label);

describe('describeSettingsServer', () => {
  it.each([
    ['its own Server', own],
    ['a Server it paired with', macMini],
  ])('lists Devices and Notifications on a Mac looking at %s', (_, server) => {
    expect(listWideLabels(server, true)).toEqual(
      expect.arrayContaining(['Devices', 'Notifications']),
    );
  });

  it('leaves Devices and Notifications out on a Device with no Server of its own', () => {
    expect(listWideLabels(macMini, false)).not.toContain('Devices');
    expect(listWideLabels(macMini, false)).not.toContain('Notifications');
  });
});
