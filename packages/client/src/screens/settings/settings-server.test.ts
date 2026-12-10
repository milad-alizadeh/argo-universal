import { describe, expect, it } from 'vitest';
import { ownServerId, ownServerName } from '#lib/product/server-scope';
import { settingsRows } from './settings-list/settings-list-data';
import { readySettings } from './settings-list/settings-list-view-fixtures';
import { settingsServer } from './settings-server';

const own = { id: ownServerId, name: ownServerName, serverDevice: true };
const macMini = { id: 'mac-mini', name: 'Mac mini', serverDevice: false };

const wideLabels = (server: typeof own, ownServer: boolean): string[] =>
  settingsRows(
    {
      ...readySettings,
      ...settingsServer(server, ownServer),
      onSelect: () => undefined,
      onThemeChange: () => undefined,
    },
    true,
  ).map((row) => row.label);

describe('settingsServer', () => {
  it('lists Devices and Notifications on a Mac looking at its own Server', () => {
    expect(wideLabels(own, true)).toEqual(
      expect.arrayContaining(['Devices', 'Notifications']),
    );
  });

  it('keeps Devices and Notifications on a Mac looking at a Server it paired with', () => {
    expect(wideLabels(macMini, true)).toEqual(
      expect.arrayContaining(['Devices', 'Notifications']),
    );
  });

  it('leaves Devices out on a Device with no Server of its own', () => {
    expect(wideLabels(macMini, false)).not.toContain('Devices');
  });
});
