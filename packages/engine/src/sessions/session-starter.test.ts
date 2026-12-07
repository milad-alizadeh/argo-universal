import { expect, it } from 'vitest';
import { sessionOrigin, userOrigin } from './prompt-sender';
import { devicesMarkdown, sessionStarter } from './session-starter';

const studio = { name: 'Studio', platform: 'macos' as const };

const devicesFor = (origin: Parameters<typeof sessionStarter>[0]): string =>
  devicesMarkdown(studio, sessionStarter(origin));

it("says another Agent started a Session one Session started, with no person's Device", () => {
  expect(devicesFor(sessionOrigin('caller', 'Fix the build'))).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac. Another Agent started this Session, so no person's Device started it.`,
  );
});

it("says a Plugin started a Session, with no person's Device", () => {
  expect(
    devicesFor({
      startedBySessionId: null,
      sender: { type: 'plugin', pluginId: 'github', title: 'GitHub' },
    }),
  ).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac. A Plugin started this Session, so no person's Device started it.`,
  );
});

it('says the argo CLI started a Session on the Server Device', () => {
  expect(devicesFor({ ...userOrigin, startedFrom: { type: 'cli' } })).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac. This Session was started through the argo CLI on that same Mac.`,
  );
});

it('names an Android Device the person started a Session from', () => {
  expect(
    devicesFor({
      ...userOrigin,
      startedFrom: {
        type: 'device',
        name: 'Pixel',
        platform: 'android',
        serverDevice: false,
      },
    }),
  ).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac. The person started this Session from "Pixel", an Android phone or tablet, not from the Server's computer. That is where the Session started; the person may move to another Device later.`,
  );
});

it('names only the Server Device for a Session made before Argo kept who started it', () => {
  expect(devicesMarkdown(studio, null)).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac.`,
  );
});

it("keeps the person's Device on a handoff, which continues another Session", () => {
  expect(
    devicesFor({
      ...sessionOrigin('source', 'Fix the build'),
      startedFrom: {
        type: 'device',
        name: 'Studio',
        platform: 'macos',
        serverDevice: true,
      },
    }),
  ).toBe(
    `## Devices\n\nArgo's Server runs on "Studio", a Mac. The person started this Session on that same Mac. That is where the Session started; the person may move to another Device later.`,
  );
});
