import type { ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from '../../app.config';
import appJson from '../../app.json';

const activityTypes = (): unknown => {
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
  }).ios?.infoPlist?.NSUserActivityTypes;
};

describe('the iOS App and Apple Handoff', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['development', 'release'])(
    'declares Argo’s activity type in the %s variant',
    (variant) => {
      vi.stubEnv('APP_VARIANT', variant);

      expect(activityTypes()).toEqual(['dev.argo.app.place']);
    },
  );
});
