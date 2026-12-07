import type { ForgeConfig } from '@electron-forge/shared-types';
import { keychainSigningIdentity } from './signing-identity';

type Signing = Extract<
  NonNullable<ForgeConfig['packagerConfig']>['osxSign'],
  object
>;

// What V8 needs to compile, and the microphone a Conversation listens through.
const entitlements = [
  'com.apple.security.cs.allow-jit',
  'com.apple.security.device.audio-input',
];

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
    ...(!ownEntitlements.test(file) && { entitlements: [...entitlements] }),
  }),
});
