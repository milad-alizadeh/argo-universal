import { describe, expect, it } from 'vitest';
import { plistFacts } from './bundle-plist';

// `plutil -convert json` writes the Info.plist of a built bundle in this shape.
const infoPlist = JSON.stringify({
  CFBundleIdentifier: 'dev.argo.desktop',
  CFBundleDisplayName: 'Argo',
  LSMinimumSystemVersion: '15.0',
  NSMicrophoneUsageDescription: 'Argo listens through the microphone.',
  CFBundleURLTypes: [{ CFBundleURLName: 'Argo', CFBundleURLSchemes: ['argo'] }],
  NSUserActivityTypes: ['dev.argo.app.place'],
});

describe('plistFacts', () => {
  it('reads what a built bundle declares about itself', () => {
    expect(plistFacts(infoPlist, ['cli/bin/argo.mjs'])).toEqual({
      bundleIdentifier: 'dev.argo.desktop',
      displayName: 'Argo',
      minimumSystemVersion: '15.0',
      microphoneUsage: 'Argo listens through the microphone.',
      urlSchemes: ['argo'],
      activityTypes: ['dev.argo.app.place'],
      resources: ['cli/bin/argo.mjs'],
    });
  });

  it('leaves a plist that declares nothing with nothing to find', () => {
    expect(plistFacts('{}', [])).toEqual({
      bundleIdentifier: undefined,
      displayName: undefined,
      minimumSystemVersion: undefined,
      microphoneUsage: undefined,
      urlSchemes: [],
      activityTypes: [],
      resources: [],
    });
  });

  it('refuses a plist whose schemes are not a list of strings', () => {
    expect(() =>
      plistFacts(JSON.stringify({ CFBundleURLTypes: 'argo' }), []),
    ).toThrow('CFBundleURLTypes');
  });
});
