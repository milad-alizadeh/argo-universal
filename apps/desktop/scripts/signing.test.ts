import { describe, expect, it } from 'vitest';
import {
  appEntitlementsFile,
  appIdentity,
  argoSigning,
  carriedAsPublished,
} from './signing';

// The real one reads the Mac's keychain.
const sign: Parameters<typeof appIdentity>[1] = () => ({
  identity: 'Apple Development',
});

describe('the identity packaging gives the app', () => {
  it('is Argo’s, signed, under `build:app`', () => {
    expect(appIdentity(true, sign)).toEqual({
      name: 'Argo',
      appBundleId: 'dev.argo.desktop',
      osxSign: { identity: 'Apple Development' },
    });
  });

  // Packager then names it after package.json, apart from Argo.app.
  it('is left to Packager under a plain `package`', () => {
    expect(appIdentity(false, sign)).toEqual({});
  });
});

describe('how Argo.app is signed', () => {
  const signing = argoSigning('IDENTITY', 'argo.provisionprofile');
  const built = '/out/Argo-darwin-arm64/Argo.app';

  const entitlementsOf = (file: string): string | string[] | undefined =>
    signing.optionsForFile?.(file, { platform: 'darwin' }).entitlements;

  it('embeds the provisioning profile', () => {
    expect(signing).toMatchObject({
      provisioningProfile: 'argo.provisionprofile',
      preEmbedProvisioningProfile: true,
    });
  });

  // Only the app carries the profile, so nothing inside it may claim the identity.
  it('gives the app alone its identity', () => {
    expect(entitlementsOf(built)).toBe(appEntitlementsFile);
    expect(
      entitlementsOf(`${built}/Contents/Frameworks/Argo Helper.app`),
    ).toEqual([
      'com.apple.security.cs.allow-jit',
      'com.apple.security.device.audio-input',
    ]);
    expect(
      entitlementsOf(`${built}/Contents/Frameworks/Argo Helper (Renderer).app`),
    ).toBeUndefined();
  });

  // The helpers Plugins run are Argo's own code, so they are signed as the app is, not carried as published.
  it('signs the helpers Plugins run, with Calendars and Reminders access', () => {
    const eventKit = `${built}/Contents/Resources/helpers/argo-eventkit`;

    expect(signing.ignore).toBe(carriedAsPublished);
    expect(carriedAsPublished(eventKit)).toBe(false);
    expect(entitlementsOf(eventKit)).toEqual([
      'com.apple.security.personal-information.calendars',
      'com.apple.security.personal-information.reminders',
    ]);
  });

  it('still carries the Server’s own Resources with their publishers’ signatures', () => {
    expect(
      carriedAsPublished(
        `${built}/Contents/Resources/server/node_modules/x.node`,
      ),
    ).toBe(true);
  });
});
