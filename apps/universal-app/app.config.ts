import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * `APP_VARIANT=release` at `expo prebuild` gives the iOS App its own bundle id, name and link schemes, so a
 * Release build installs beside the development build on one Device and neither replaces the other or
 * answers the other's links (docs.expo.dev/tutorial/eas/multiple-app-variants). Everything else comes
 * from app.json.
 *
 * The Xcode project stays `Argo`: only the name under the icon changes. `exp+argo://` is the link Expo
 * opens a development build with, so the Release App does not claim it.
 */
export default ({ config }: ConfigContext): Partial<ExpoConfig> => {
  if (process.env.APP_VARIANT !== 'release') return config;

  return {
    ...config,
    scheme: 'argo-release',
    ios: {
      ...config.ios,
      bundleIdentifier: 'dev.argo.app.release',
      infoPlist: {
        ...config.ios?.infoPlist,
        CFBundleDisplayName: 'Argo Release',
      },
    },
    plugins: config.plugins?.map((plugin) =>
      plugin === 'expo-dev-client'
        ? ['expo-dev-client', { addGeneratedScheme: false }]
        : plugin,
    ),
  };
};
