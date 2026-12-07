import { describe, expect, it } from 'vitest';
import { type BundleFacts, bundleProblems } from './bundle-check';

const soundBundle: BundleFacts = {
  bundleIdentifier: 'dev.argo.desktop',
  displayName: 'Argo',
  minimumSystemVersion: '15.0',
  microphoneUsage:
    'Argo listens through the microphone while you talk in a Conversation.',
  urlSchemes: ['argo'],
  activityTypes: ['dev.argo.app.place'],
  resources: ['cli/bin/argo.mjs', 'universal-app/dist/index.html'],
};

describe('bundleProblems', () => {
  it('accepts a bundle that macOS treats as Argo', () => {
    expect(bundleProblems(soundBundle)).toEqual([]);
  });

  it('reports the bundle id Electron leaves behind', () => {
    expect(
      bundleProblems({ ...soundBundle, bundleIdentifier: 'com.electron.argo' }),
    ).toEqual([
      'CFBundleIdentifier is com.electron.argo, not dev.argo.desktop',
    ]);
  });

  it('reports a name under the icon that is not Argo', () => {
    expect(
      bundleProblems({ ...soundBundle, displayName: 'Argo Universal' }),
    ).toEqual(['CFBundleDisplayName is Argo Universal, not Argo']);
  });

  it('reports a minimum system older than the one Argo supports', () => {
    expect(
      bundleProblems({ ...soundBundle, minimumSystemVersion: '11.0' }),
    ).toEqual(['LSMinimumSystemVersion is 11.0, not 15.0']);
  });

  it('reports a bundle that would ask for the microphone without saying why', () => {
    expect(
      bundleProblems({ ...soundBundle, microphoneUsage: undefined }),
    ).toEqual([
      'NSMicrophoneUsageDescription is undefined, not Argo listens through the microphone while you talk in a Conversation.',
    ]);
  });

  it('reports a bundle the system would not open Screen links in', () => {
    expect(bundleProblems({ ...soundBundle, urlSchemes: [] })).toEqual([
      'CFBundleURLTypes declares no argo scheme',
    ]);
  });

  it('reports a bundle Apple Handoff would never reach', () => {
    expect(bundleProblems({ ...soundBundle, activityTypes: [] })).toEqual([
      'NSUserActivityTypes does not declare dev.argo.app.place',
    ]);
  });

  it('reports a bundle that carries neither the CLI nor the web export', () => {
    expect(bundleProblems({ ...soundBundle, resources: [] })).toEqual([
      'Contents/Resources is missing cli/bin/argo.mjs',
      'Contents/Resources is missing universal-app/dist/index.html',
    ]);
  });
});
