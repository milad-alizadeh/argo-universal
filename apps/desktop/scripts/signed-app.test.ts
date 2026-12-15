import { describe, expect, it } from 'vitest';
import { type AppFacts, signedAppProblems } from './signed-app';

// As `codesign -dv` writes it.
const signature = [
  'Identifier=dev.argo.desktop',
  'Format=app bundle with Mach-O thin (arm64)',
  'CodeDirectory v=20500 size=444 flags=0x10000(runtime) hashes=3+7 location=embedded',
  'TeamIdentifier=47PZ65GHW6',
].join('\n');

const bundleId = 'dev.argo.desktop';

const jit = { 'com.apple.security.cs.allow-jit': true };

const listening = { ...jit, 'com.apple.security.device.audio-input': true };

const identified = {
  'com.apple.application-identifier': '47PZ65GHW6.dev.argo.desktop',
  'com.apple.developer.team-identifier': '47PZ65GHW6',
};

const personal = {
  'com.apple.security.personal-information.calendars': true,
  'com.apple.security.personal-information.reminders': true,
};

const app = {
  signature,
  entitlements: { ...listening, ...personal, ...identified },
};

const eventKit = {
  signature: signature.replace(bundleId, 'argo-eventkit'),
  entitlements: personal,
};

const helper = { signature, entitlements: listening };

const renderer = { signature, entitlements: jit };

const unhardened = signature.replace('0x10000(runtime)', '0x0(none)');

const info = {
  CFBundleIdentifier: bundleId,
  LSMinimumSystemVersion: '15.0',
  NSUserActivityTypes: ['app.argo.place'],
  CFBundleURLTypes: [{ CFBundleURLName: 'Argo', CFBundleURLSchemes: ['argo'] }],
  NSCalendarsFullAccessUsageDescription:
    'Agents read and change your Calendar.',
  NSRemindersFullAccessUsageDescription:
    'Agents read and change your Reminders.',
};

const problems = (facts: Partial<AppFacts>): string[] =>
  signedAppProblems({
    info,
    profile: true,
    app,
    helper,
    renderer,
    eventKit,
    ...facts,
  });

const appSigned = (changed: string): Partial<AppFacts> => ({
  app: { ...app, signature: changed },
});

const notAsEntitled =
  'The app is not entitled to exactly com.apple.security.cs.allow-jit, com.apple.security.device.audio-input, com.apple.security.personal-information.calendars, com.apple.security.personal-information.reminders, com.apple.application-identifier="47PZ65GHW6.dev.argo.desktop", com.apple.developer.team-identifier="47PZ65GHW6".';

const entitled = (
  entitlements: AppFacts['app']['entitlements'],
): Partial<AppFacts> => ({ app: { ...app, entitlements } });

describe('the check of the built Argo.app', () => {
  it('passes the app as it should be', () => {
    expect(problems({})).toEqual([]);
  });

  it.each([
    [
      'another team',
      appSigned(signature.replace('47PZ65GHW6', 'QQQQQQQQQQ')),
      'It is not signed by team 47PZ65GHW6.',
    ],
    [
      'no team, as an ad hoc signature has',
      appSigned(signature.replace('47PZ65GHW6', 'not set')),
      'It is not signed by team 47PZ65GHW6.',
    ],
    [
      'another signed identifier',
      appSigned(signature.replace(bundleId, 'Electron')),
      'Its signature is not for dev.argo.desktop.',
    ],
    [
      'another bundle id',
      { info: { ...info, CFBundleIdentifier: 'com.electron.argo' } },
      'Its bundle id is not dev.argo.desktop.',
    ],
    [
      'no activity types',
      { info: { ...info, NSUserActivityTypes: undefined } },
      'NSUserActivityTypes does not name app.argo.place.',
    ],
    [
      'no argo URL scheme',
      { info: { ...info, CFBundleURLTypes: [] } },
      'It does not open argo:// links.',
    ],
    [
      'another minimum system version',
      { info: { ...info, LSMinimumSystemVersion: '12.0' } },
      'Its minimum system version is not 15.0.',
    ],
    [
      'no hardened runtime',
      appSigned(unhardened),
      'The app runs without the hardened runtime.',
    ],
    [
      'a Renderer helper without the hardened runtime',
      { renderer: { ...renderer, signature: unhardened } },
      'The Renderer helper runs without the hardened runtime.',
    ],
    [
      'no microphone entitlement',
      entitled({ ...jit, ...personal, ...identified }),
      notAsEntitled,
    ],
    [
      'no JIT entitlement',
      entitled({
        'com.apple.security.device.audio-input': true,
        ...personal,
        ...identified,
      }),
      notAsEntitled,
    ],
    [
      'an entitlement nobody decided on',
      entitled({
        ...app.entitlements,
        'com.apple.security.automation.apple-events': true,
      }),
      notAsEntitled,
    ],
    // macOS then offers its activities without the team, and the iOS App shows nothing.
    [
      'no identity entitlements',
      entitled({ ...listening, ...personal }),
      notAsEntitled,
    ],
    [
      'another application identifier',
      entitled({
        ...app.entitlements,
        'com.apple.application-identifier': '47PZ65GHW6.*',
      }),
      notAsEntitled,
    ],
    [
      'no provisioning profile',
      { profile: false },
      'It carries no provisioning profile, without which macOS will not run its identity entitlements.',
    ],
    [
      'a helper with an identity no profile covers',
      {
        helper: { ...helper, entitlements: { ...listening, ...identified } },
      },
      'The helper is not entitled to exactly com.apple.security.cs.allow-jit, com.apple.security.device.audio-input.',
    ],
    [
      'a helper that cannot listen',
      { helper: { ...helper, entitlements: jit } },
      'The helper is not entitled to exactly com.apple.security.cs.allow-jit, com.apple.security.device.audio-input.',
    ],
    [
      'a Renderer helper with the app’s entitlements',
      { renderer: { ...renderer, entitlements: listening } },
      'The Renderer helper is not entitled to exactly com.apple.security.cs.allow-jit.',
    ],
  ])('fails an app with %s', (_name, facts, problem) => {
    expect(problems(facts)).toEqual([problem]);
  });
});

describe('the check of what EventKit needs in Argo.app', () => {
  it.each([
    [
      'no Calendars entitlement, without which macOS refuses EventKit access',
      entitled({ ...listening, ...identified }),
      notAsEntitled,
    ],
    [
      'no Calendars usage description',
      { info: { ...info, NSCalendarsFullAccessUsageDescription: undefined } },
      'It does not say why it asks for Calendar access.',
    ],
    [
      'no Reminders usage description',
      { info: { ...info, NSRemindersFullAccessUsageDescription: '' } },
      'It does not say why it asks for Reminders access.',
    ],
    [
      'an EventKit helper of another team',
      {
        eventKit: {
          ...eventKit,
          signature: eventKit.signature.replace('47PZ65GHW6', 'not set'),
        },
      },
      'The EventKit helper is not signed by team 47PZ65GHW6.',
    ],
    [
      'an EventKit helper without the hardened runtime',
      { eventKit: { ...eventKit, signature: unhardened } },
      'The EventKit helper runs without the hardened runtime.',
    ],
    [
      'an EventKit helper that disclaims nothing but lacks Reminders',
      {
        eventKit: {
          ...eventKit,
          entitlements: {
            'com.apple.security.personal-information.calendars': true,
          },
        },
      },
      'The EventKit helper is not entitled to exactly com.apple.security.personal-information.calendars, com.apple.security.personal-information.reminders.',
    ],
  ])('fails an app with %s', (_name, facts, problem) => {
    expect(problems(facts)).toEqual([problem]);
  });
});
