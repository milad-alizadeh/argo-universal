import { appleHandoffActivityType } from '@repo/client/apple-handoff-routes';
import type { ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from '../../app.config';
import appJson from '../../app.json';

type InfoPlist = NonNullable<ExpoConfig['ios']>['infoPlist'];

const infoPlist = (): InfoPlist => {
  const config: ExpoConfig = {
    name: appJson.expo.name,
    slug: appJson.expo.slug,
    ios: { infoPlist: appJson.expo.ios.infoPlist },
  };

  return appConfig({
    config,
    projectRoot: '',
    staticConfigPath: null,
    packageJsonPath: '',
  }).ios?.infoPlist;
};

describe('the iOS App and Apple Handoff', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['development', 'release'])(
    'declares Argo’s activity type in the %s variant',
    (variant) => {
      vi.stubEnv('APP_VARIANT', variant);

      expect(infoPlist()).toMatchObject({
        NSUserActivityTypes: [appleHandoffActivityType],
      });
    },
  );
});
