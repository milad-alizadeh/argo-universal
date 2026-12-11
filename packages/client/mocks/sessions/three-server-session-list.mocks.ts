import type { AppServer } from '#features/servers';
import { liveSessionListFixture } from './live-session-list.mocks';
import {
  offlineUrl,
  type TwoServerFixture,
  twoServerFixture,
} from './two-server-session-list.mocks';

const macStudio: AppServer = {
  id: 'mac-studio',
  name: 'Mac Studio in the upstairs office',
  serverDevice: false,
  url: offlineUrl,
};

// The two Servers' Sessions, and a Mac Studio paired as well: more Server tabs than the bar fits.
export function threeServerFixture(): TwoServerFixture {
  const fixture = twoServerFixture();

  return {
    ...fixture,
    third: {
      server: macStudio,
      source: liveSessionListFixture(
        undefined,
        macStudio.id,
        fixture.macBookPro.queryClient,
      ),
    },
  };
}
