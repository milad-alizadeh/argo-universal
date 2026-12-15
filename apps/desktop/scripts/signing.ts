import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { productName } from '@repo/contracts/product-identity';
import { macProvisioningProfile } from './provisioning-profile';
import {
  appEntitlements,
  appFile,
  eventKitEntitlements,
  helpersFolder,
} from './signed-app';
import { keychainSigningIdentities, bundleId } from './signing-identity';

type Packaging = NonNullable<ForgeConfig['packagerConfig']>;

type Signing = Extract<Packaging['osxSign'], object>;

// These helpers keep the entitlements Electron's signer gives them.
const ownEntitlements = /\((GPU|Plugin|Renderer)\)\.app/;

/*
 * The Server runs under the person's own Node, so what it loads from the app's Resources keeps its publisher's
 * signature. The app's signature still seals each of those files.
 */
const carried = `/${appFile}/Contents/Resources/`;

// Except the programs Argo builds for Plugins, which are Argo's own and signed as the app is (ADR-0082).
const helpers = `/${appFile}/${helpersFolder}/`;

// The app's own entitlements: what its helpers have, and its identity.
export const appEntitlementsFile = path.join(
  import.meta.dirname,
  'app-entitlements.plist',
);

// What the signer leaves with its publisher's signature.
export const carriedAsPublished = (file: string): boolean =>
  file.includes(carried) && !file.includes(helpers);

const entitlementsFor = (file: string): string | string[] | undefined => {
  if (path.basename(file) === appFile) return appEntitlementsFile;

  if (file.includes(helpers)) return [...eventKitEntitlements];

  return ownEntitlements.test(file) ? undefined : [...appEntitlements];
};

// Signs for the team's own Macs: no notarization, so no timestamp from Apple.
export const argoSigning = (identity: string, profile: string): Signing => ({
  identity,
  type: 'development',
  // Packager would otherwise only warn, and leave an unsigned app.
  continueOnError: false,
  preAutoEntitlements: false,
  provisioningProfile: profile,
  preEmbedProvisioningProfile: true,
  ignore: carriedAsPublished,
  optionsForFile: (file: string) => {
    const entitlements = entitlementsFor(file);

    return { timestamp: 'none', ...(entitlements && { entitlements }) };
  },
});

const teamSigning = (): Signing => {
  const { identity, profile } = macProvisioningProfile(
    keychainSigningIdentities(),
  );

  return argoSigning(identity, profile);
};

/*
 * Only the signed build takes the product's name and bundle id, so a plain `package` can neither pass for it nor
 * write over it.
 */
export const appIdentity = (
  buildingApp: boolean,
  sign: () => Signing = teamSigning,
): Pick<Packaging, 'name' | 'appBundleId' | 'osxSign'> =>
  buildingApp
    ? {
        // The bundle's name only: the app data folder follows package.json's productName, as in development.
        name: productName,
        appBundleId: bundleId,
        // Throws as Forge reads its config, so nothing is packaged without the team's identity and profile.
        osxSign: sign(),
      }
    : {};
