import type { ForgeConfig } from '@electron-forge/shared-types';
import { productName } from '@repo/contracts/product-identity';
import { appEntitlements, appFile, bundleId } from './signed-app';
import { keychainSigningIdentity } from './signing-identity';

type Packaging = NonNullable<ForgeConfig['packagerConfig']>;

type Signing = Extract<Packaging['osxSign'], object>;

// These helpers keep the entitlements Electron's signer gives them.
const ownEntitlements = /\((GPU|Plugin|Renderer)\)\.app/;

/*
 * The Server runs under the person's own Node, so what it loads from the app's Resources keeps its publisher's
 * signature. The app's signature still seals each of those files.
 */
const carried = `/${appFile}/Contents/Resources/`;

// Signs for the team's own Macs: no notarization, so no timestamp from Apple.
const argoSigning = (): Signing => ({
  identity: keychainSigningIdentity(),
  type: 'development',
  // Packager would otherwise only warn, and leave an unsigned app.
  continueOnError: false,
  preAutoEntitlements: false,
  preEmbedProvisioningProfile: false,
  ignore: (file: string): boolean => file.includes(carried),
  optionsForFile: (file: string) => ({
    timestamp: 'none',
    ...(!ownEntitlements.test(file) && { entitlements: [...appEntitlements] }),
  }),
});

/*
 * Only the signed build takes the product's name and bundle id, so a plain `package` can neither pass for it nor
 * write over it.
 */
export const appIdentity = (
  buildingApp: boolean,
  sign: () => Signing = argoSigning,
): Pick<Packaging, 'name' | 'appBundleId' | 'osxSign'> =>
  buildingApp
    ? {
        // The bundle's name only: the app data folder follows package.json's productName, as in development.
        name: productName,
        appBundleId: bundleId,
        // Throws as Forge reads its config, so nothing is packaged without the team's identity.
        osxSign: sign(),
      }
    : {};
