import { describe, expect, it } from 'vitest';
import {
  type ProvisioningProfile,
  provisioningProfile,
} from './provisioning-profile';

const signer = {
  certificates: ['A'.repeat(40)],
  device: '00006000-0000000000000001',
  now: new Date('2026-12-08T00:00:00Z'),
};

const wildcard: ProvisioningProfile = {
  file: 'wildcard.provisionprofile',
  platforms: ['OSX'],
  applicationIdentifier: '47PZ65GHW6.*',
  certificates: signer.certificates,
  devices: [signer.device],
  expires: new Date('2027-01-01T00:00:00Z'),
};

const named = (
  file: string,
  changed: Partial<ProvisioningProfile>,
): ProvisioningProfile => ({ ...wildcard, file, ...changed });

describe('the provisioning profile Argo.app is built with', () => {
  it('is a Mac profile of the team for the app', () => {
    expect(provisioningProfile([wildcard], signer)).toEqual({
      profile: 'wildcard.provisionprofile',
      identity: 'A'.repeat(40),
    });
  });

  // A keychain often holds several of the team's certificates; a profile lists only some.
  it('signs with the keychain’s certificate that the profile lists', () => {
    const certificates = ['C'.repeat(40), ...signer.certificates];

    expect(
      provisioningProfile([wildcard], { ...signer, certificates }).identity,
    ).toBe('A'.repeat(40));
  });

  const longer = named('longer.provisionprofile', {
    expires: new Date('2028-01-01T00:00:00Z'),
  });

  it('is the one naming the app over a wildcard that lasts longer', () => {
    const exact = named('exact.provisionprofile', {
      applicationIdentifier: '47PZ65GHW6.dev.argo.desktop',
    });

    expect(provisioningProfile([wildcard, longer, exact], signer).profile).toBe(
      'exact.provisionprofile',
    );
  });

  it('is the one that lasts longest among equals', () => {
    expect(provisioningProfile([wildcard, longer], signer).profile).toBe(
      'longer.provisionprofile',
    );
  });

  it.each([
    ['for iOS', { platforms: ['iOS'] }],
    ['of another team', { applicationIdentifier: 'QQQQQQQQQQ.*' }],
    ['for another app', { applicationIdentifier: '47PZ65GHW6.dev.argo.app' }],
    ['without the signing certificate', { certificates: ['B'.repeat(40)] }],
    ['without this Mac', { devices: ['another'] }],
    ['that has expired', { expires: new Date('2026-12-07T00:00:00Z') }],
  ])('is never one %s, and the build says how to get one', (_name, changed) => {
    expect(() =>
      provisioningProfile([named('other', changed)], signer),
    ).toThrow(
      'No macOS development provisioning profile on this Mac covers 47PZ65GHW6.dev.argo.desktop',
    );
  });
});
