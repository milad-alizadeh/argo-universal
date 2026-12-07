import { describe, expect, it } from 'vitest';
import { type AppFacts, signedAppProblems } from './signed-app';

// As `codesign -dv` writes it.
const signature = [
  'Identifier=dev.argo.desktop',
  'Format=app bundle with Mach-O thin (arm64)',
  'TeamIdentifier=47PZ65GHW6',
].join('\n');

const info = {
  CFBundleIdentifier: 'dev.argo.desktop',
  LSMinimumSystemVersion: '15.0',
  NSUserActivityTypes: ['dev.argo.app.place'],
  CFBundleURLTypes: [{ CFBundleURLName: 'Argo', CFBundleURLSchemes: ['argo'] }],
};

const problems = (facts: Partial<AppFacts>): string[] =>
  signedAppProblems({ signature, info, ...facts });

describe('the check of the built Argo.app', () => {
  it('passes the app as it should be', () => {
    expect(problems({})).toEqual([]);
  });

  it.each([
    [
      'another team',
      { signature: signature.replace('47PZ65GHW6', 'QQQQQQQQQQ') },
      'It is not signed by team 47PZ65GHW6.',
    ],
    [
      'no team, as an ad hoc signature has',
      { signature: signature.replace('47PZ65GHW6', 'not set') },
      'It is not signed by team 47PZ65GHW6.',
    ],
    [
      'another signed identifier',
      { signature: signature.replace('dev.argo.desktop', 'Electron') },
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
  ])('fails an app with %s', (_name, facts, problem) => {
    expect(problems(facts)).toEqual([problem]);
  });
});
