import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * `APP_VARIANT=release` gives the iOS App its own bundle id, name under the icon and link scheme, so a
 * Release build installs beside the development build (docs.expo.dev/tutorial/eas/multiple-app-variants).
 * Everything else comes from app.json. The name is set in Info.plist so the Xcode project stays `Argo`.
 */
export default ({ config }: ConfigContext): Partial<ExpoConfig> => {
  const googleServicesFile = process.env.ARGO_ANDROID_GOOGLE_SERVICES_FILE;

  const app = {
    ...config,
    android: {
      ...config.android,
      ...(googleServicesFile && { googleServicesFile }),
    },
  };

  if (process.env.APP_VARIANT !== 'release') return app;

  return {
    ...app,
    scheme: 'argo-release',
    ios: {
      ...config.ios,
      bundleIdentifier: 'dev.argo.app.release',
      entitlements: {
        ...config.ios?.entitlements,
        'aps-environment': 'production',
      },
      infoPlist: {
        ...config.ios?.infoPlist,
        CFBundleDisplayName: 'Argo Release',
      },
    },
  };
};
