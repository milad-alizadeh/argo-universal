import type { ForgeConfig } from '@electron-forge/shared-types';
import { appEntitlements } from './signed-app';
import { keychainSigningIdentity } from './signing-identity';

type Signing = Extract<
  NonNullable<ForgeConfig['packagerConfig']>['osxSign'],
  object
>;

// These helpers keep the entitlements Electron's signer gives them.
const ownEntitlements = /\((GPU|Plugin|Renderer)\)\.app/;

/*
 * The Server runs under the person's own Node, so what it loads from the app's Resources keeps its publisher's
 * signature. The app's signature still seals each of those files.
 */
const carried = /\/Argo\.app\/Contents\/Resources\//;

// Signs for the team's own Macs: no notarization, so no timestamp from Apple.
export const argoSigning = (): Signing => ({
  identity: keychainSigningIdentity(),
  type: 'development',
  // Packager would otherwise only warn, and leave an unsigned app.
  continueOnError: false,
  preAutoEntitlements: false,
  preEmbedProvisioningProfile: false,
  ignore: (file: string): boolean => carried.test(file),
  optionsForFile: (file: string) => ({
    timestamp: 'none',
    ...(!ownEntitlements.test(file) && { entitlements: [...appEntitlements] }),
  }),
});
