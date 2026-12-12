import { appleHandoffActivityType } from '@repo/client/apple-handoff-routes';
import type { ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from '../../app.config';
import appJson from '../../app.json';

const configured = (): Partial<ExpoConfig> => {
  const config: ExpoConfig = {
    name: appJson.expo.name,
    slug: appJson.expo.slug,
    scheme: appJson.expo.scheme,
    ios: {
      bundleIdentifier: appJson.expo.ios.bundleIdentifier,
      infoPlist: appJson.expo.ios.infoPlist,
    },
    android: {
      package: appJson.expo.android.package,
    },
  };

  return appConfig({
    config,
    projectRoot: '',
    staticConfigPath: null,
    packageJsonPath: '',
  });
};

type IosInfoPlist = NonNullable<ExpoConfig['ios']>['infoPlist'];

const infoPlist = (): IosInfoPlist | undefined => configured().ios?.infoPlist;

describe('the iOS App and Apple Handoff', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['development', 'preview', 'production'])(
    'declares Argo’s activity type in the %s variant',
    (variant) => {
      vi.stubEnv('APP_VARIANT', variant === 'production' ? undefined : variant);

      expect(infoPlist()).toMatchObject({
        NSUserActivityTypes: [appleHandoffActivityType],
      });
    },
  );
});

// Without screen-capture, iOS ends a Screen share the moment Argo leaves the foreground (#3248).
describe('the iOS App and a Screen share in the background', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['development', 'preview', 'production'])(
    'keeps the screen-capture and audio background modes in the %s variant',
    (variant) => {
      vi.stubEnv('APP_VARIANT', variant === 'production' ? undefined : variant);

      expect(infoPlist()?.UIBackgroundModes).toEqual(
        expect.arrayContaining(['audio', 'screen-capture']),
      );
    },
  );
});

describe('the iOS app variants', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the development bundle id and leaves the other App Groups off it', () => {
    vi.stubEnv('APP_VARIANT', 'development');

    expect(configured()).toMatchObject({
      scheme: 'argo',
      ios: {
        bundleIdentifier: 'app.argo.dev',
        infoPlist: { CFBundleDisplayName: 'Argo Dev' },
      },
      android: { package: 'app.argo.dev' },
    });
    expect(
      configured().ios?.entitlements?.['com.apple.security.application-groups'],
    ).toBeUndefined();
  });

  it('gives the preview variant its own bundle id, scheme and App Group', () => {
    vi.stubEnv('APP_VARIANT', 'preview');

    expect(configured()).toMatchObject({
      scheme: 'argo-preview',
      android: { package: 'app.argo.preview' },
      ios: {
        bundleIdentifier: 'app.argo.preview',
        entitlements: {
          'com.apple.security.application-groups': ['group.app.argo.preview'],
        },
        infoPlist: { CFBundleDisplayName: 'Argo Preview' },
      },
    });
    expect(configured().ios?.entitlements?.['aps-environment']).toBeUndefined();
  });

  it.each(['unset', 'production', 'release'])(
    'gives the production variant its own bundle id and App Group when APP_VARIANT is %s',
    (variant) => {
      vi.stubEnv('APP_VARIANT', variant === 'unset' ? undefined : variant);

      expect(configured()).toMatchObject({
        scheme: 'argo-release',
        android: { package: 'app.argo.production' },
        ios: {
          bundleIdentifier: 'app.argo.production',
          entitlements: {
            'aps-environment': 'production',
            'com.apple.security.application-groups': [
              'group.app.argo.production',
            ],
          },
          infoPlist: { CFBundleDisplayName: 'Argo' },
        },
      });
    },
  );
});
