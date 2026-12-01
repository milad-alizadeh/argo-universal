import type { ConfigContext, ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from './app.config';
import appJson from './app.json';

const devClient = 'expo-dev-client';

// The parts of app.json the variant touches, and one it must keep.
const written: Partial<ExpoConfig> = {
  name: 'Argo',
  scheme: 'argo',
  ios: {
    bundleIdentifier: 'dev.argo.app',
    infoPlist: { NSBonjourServices: ['_argo._tcp'] },
  },
  plugins: ['expo-router', devClient],
};

const context: ConfigContext = {
  config: written,
  projectRoot: '.',
  staticConfigPath: null,
  packageJsonPath: null,
};

const release = (): Partial<ExpoConfig> => {
  vi.stubEnv('APP_VARIANT', 'release');

  return appConfig(context);
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('app config', () => {
  // The variant finds the plugin by this exact entry; a tuple here would leave `exp+argo` claimed.
  it('finds expo-dev-client in app.json as the variant looks for it', () => {
    expect(appJson.expo.plugins).toContain(devClient);
  });

  it('is app.json as written when no variant is asked for', () => {
    expect(appConfig(context)).toEqual(written);
  });

  describe('the Release variant', () => {
    it('has its own bundle id, so it installs beside the development build', () => {
      expect(release().ios?.bundleIdentifier).toBe('dev.argo.app.release');
    });

    it('has its own link scheme, so neither app answers links meant for the other', () => {
      expect(release().scheme).toBe('argo-release');
    });

    it('shows its own name under the icon', () => {
      expect(release().ios?.infoPlist?.CFBundleDisplayName).toBe(
        'Argo Release',
      );
    });

    it('keeps the name the Xcode project is made from', () => {
      expect(release().name).toBe('Argo');
    });

    it('does not claim the link Expo opens a development build with', () => {
      expect(release().plugins).toEqual([
        'expo-router',
        [devClient, { addGeneratedScheme: false }],
      ]);
    });

    it('keeps what app.json sets for iOS', () => {
      expect(release().ios?.infoPlist?.NSBonjourServices).toEqual([
        '_argo._tcp',
      ]);
    });
  });
});
