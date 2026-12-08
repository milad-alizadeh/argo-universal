import { describe, expect, it } from 'vitest';
import { type AppFacts, signedAppProblems } from './signed-app';

// As `codesign -dv` writes it.
const signature = [
  'Identifier=dev.argo.desktop',
  'Format=app bundle with Mach-O thin (arm64)',
  'CodeDirectory v=20500 size=444 flags=0x10000(runtime) hashes=3+7 location=embedded',
  'TeamIdentifier=47PZ65GHW6',
].join('\n');

const jit = { 'com.apple.security.cs.allow-jit': true };

const listening = { ...jit, 'com.apple.security.device.audio-input': true };

const identified = {
  'com.apple.application-identifier': '47PZ65GHW6.dev.argo.desktop',
  'com.apple.developer.team-identifier': '47PZ65GHW6',
};

const app = { signature, entitlements: { ...listening, ...identified } };

const helper = { signature, entitlements: listening };

const renderer = { signature, entitlements: jit };

const unhardened = signature.replace('0x10000(runtime)', '0x0(none)');

const info = {
  CFBundleIdentifier: 'dev.argo.desktop',
  LSMinimumSystemVersion: '15.0',
  NSUserActivityTypes: ['dev.argo.app.place'],
  CFBundleURLTypes: [{ CFBundleURLName: 'Argo', CFBundleURLSchemes: ['argo'] }],
};

const problems = (facts: Partial<AppFacts>): string[] =>
  signedAppProblems({ info, profile: true, app, helper, renderer, ...facts });

const appSigned = (changed: string): Partial<AppFacts> => ({
  app: { ...app, signature: changed },
});

const notAsEntitled =
  'The app is not entitled to exactly com.apple.security.cs.allow-jit, com.apple.security.device.audio-input, com.apple.application-identifier="47PZ65GHW6.dev.argo.desktop", com.apple.developer.team-identifier="47PZ65GHW6".';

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
      appSigned(signature.replace('dev.argo.desktop', 'Electron')),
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
      'NSUserActivityTypes does not name dev.argo.app.place.',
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
      entitled({ ...jit, ...identified }),
      notAsEntitled,
    ],
    [
      'no JIT entitlement',
      entitled({
        'com.apple.security.device.audio-input': true,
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
    ['no identity entitlements', entitled(listening), notAsEntitled],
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
