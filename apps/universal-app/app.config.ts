import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Three installable variants (docs.expo.dev/build-reference/variants). Each has its own bundle id,
 * link scheme and home-screen name, so development, preview and production can sit on one device.
 * `APP_VARIANT=development` keeps `app.argo.dev` from app.json. `APP_VARIANT=preview` is `app.argo.preview`.
 * Unset, `production` and `release` are `app.argo.production`. `eas build --profile production` leaves the
 * variable unset. The home-screen names are "Argo Dev" (app.json), "Argo Preview" and "Argo Production".
 * Production keeps the `argo-release` scheme so existing links and Shortcuts still open it.
 * The name stays in Info.plist so the Xcode project stays `Argo`.
 */
const productionAppGroup = 'group.app.argo.production';

const previewAppGroup = 'group.app.argo.preview';

type AppVariant = 'development' | 'preview' | 'production';

interface VariantIdentity {
  scheme: string;
  bundleIdentifier: string;
  displayName: string;
  appGroup: string;
}

const appVariant = (): AppVariant => {
  if (process.env.APP_VARIANT === 'development') return 'development';

  if (process.env.APP_VARIANT === 'preview') return 'preview';

  return 'production';
};

const variantIdentity = (
  variant: Exclude<AppVariant, 'development'>,
): VariantIdentity => {
  if (variant === 'preview') {
    return {
      scheme: 'argo-preview',
      bundleIdentifier: 'app.argo.preview',
      displayName: 'Argo Preview',
      appGroup: previewAppGroup,
    };
  }

  return {
    scheme: 'argo-release',
    bundleIdentifier: 'app.argo.production',
    displayName: 'Argo Production',
    appGroup: productionAppGroup,
  };
};

export default ({ config }: ConfigContext): Partial<ExpoConfig> => {
  const googleServicesFile = process.env.ARGO_ANDROID_GOOGLE_SERVICES_FILE;

  const variant = appVariant();

  const app = {
    ...config,
    android: {
      ...config.android,
      ...(googleServicesFile && { googleServicesFile }),
    },
  };

  if (variant === 'development') return app;

  const identity = variantIdentity(variant);

  return {
    ...app,
    scheme: identity.scheme,
    android: {
      ...app.android,
      package: identity.bundleIdentifier,
    },
    ios: {
      ...config.ios,
      bundleIdentifier: identity.bundleIdentifier,
      entitlements: {
        ...config.ios?.entitlements,
        ...(variant === 'production' && { 'aps-environment': 'production' }),
        'com.apple.security.application-groups': [identity.appGroup],
      },
      infoPlist: {
        ...config.ios?.infoPlist,
        CFBundleDisplayName: identity.displayName,
      },
    },
  };
};
