import type { ServerScope } from '#lib/product/server-scope';
import type { SettingsListViewProps } from './settings-list/settings-list-props';

/*
 * Which Server the pages are of, and whether the list is a paired Device's (ADR-0022). A Device that runs a Server of
 * its own is that Server's Server Device whichever Server it looks at, so its list keeps Devices and Notifications:
 * a Mac looking at another Mac's Sessions still lists its own Devices. Only a Device with no Server of its own, such
 * as a phone, reads as paired.
 */
export const describeSettingsServer = (
  server: ServerScope,
  runsOwnServer: boolean,
): Pick<SettingsListViewProps, 'serverName' | 'paired'> => ({
  serverName: server.name,
  paired: !server.serverDevice && !runsOwnServer,
});
