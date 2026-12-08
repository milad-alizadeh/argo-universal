import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { appleTeam, bundleId } from './signing-identity';

export interface ProvisioningProfile {
  file: string;
  platforms: string[];
  // `<team>.<bundle id>`, or `<team>.*` for any of the team's apps.
  applicationIdentifier: string;
  // SHA-1 of each certificate that may sign with it, and the Macs it runs on.
  certificates: string[];
  devices: string[];
  expires: Date;
}

export interface Signer {
  // SHA-1 of each identity the keychain can sign with.
  certificates: string[];
  device: string;
  now: Date;
}

const appIdentifier = `${appleTeam}.${bundleId}`;

// The identity to sign with under it, or none when the profile does not serve this build.
const identityUnder = (
  profile: ProvisioningProfile,
  { certificates, device, now }: Signer,
): string | undefined => {
  const serves =
    profile.platforms.includes('OSX') &&
    [appIdentifier, `${appleTeam}.*`].includes(profile.applicationIdentifier) &&
    profile.devices.includes(device) &&
    profile.expires > now;

  return serves
    ? certificates.find((one) => profile.certificates.includes(one))
    : undefined;
};

export interface Signable {
  profile: string;
  identity: string;
}

const named = (profile: ProvisioningProfile): number =>
  Number(profile.applicationIdentifier === appIdentifier);

/*
 * macOS runs an app's identity entitlements only under a profile that grants them, and without them offers its
 * Apple Handoff activities without the team (ADR-0076).
 */
export function provisioningProfile(
  profiles: readonly ProvisioningProfile[],
  signer: Signer,
): Signable {
  const [best] = profiles
    .toSorted(
      (a, b) =>
        named(b) - named(a) || b.expires.getTime() - a.expires.getTime(),
    )
    .flatMap((profile) => {
      const identity = identityUnder(profile, signer);

      return identity ? [{ profile: profile.file, identity }] : [];
    });

  if (best === undefined)
    throw new Error(
      `No macOS development provisioning profile on this Mac covers ${appIdentifier}, so Argo.app was not built. In Xcode, with the team's account, build any macOS app with the com.apple.application-identifier entitlement and automatic signing once, with this Mac as the destination.`,
    );

  return best;
}

const profilesFolder = path.join(
  homedir(),
  'Library/Developer/Xcode/UserData/Provisioning Profiles',
);

const run = (command: string, args: string[], input?: string): string =>
  execFileSync(command, args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'ignore'],
  });

// A profile holds dates and data, which have no JSON form, so each key is read by itself.
const extract = (decoded: string, key: string, format: string): string =>
  run(
    '/usr/bin/plutil',
    ['-extract', key, format, '-o', '-', '-'],
    decoded,
  ).trim();

const strings = (decoded: string, key: string): string[] =>
  z.array(z.string()).parse(JSON.parse(extract(decoded, key, 'json')));

const data = /<data>([\s\S]*?)<\/data>/g;

function readProfile(file: string): ProvisioningProfile {
  const decoded = run('/usr/bin/security', ['cms', '-D', '-i', file]);

  return {
    file,
    platforms: strings(decoded, 'Platform'),
    applicationIdentifier: extract(
      decoded,
      'Entitlements.com\\.apple\\.application-identifier',
      'raw',
    ),
    certificates: [
      ...extract(decoded, 'DeveloperCertificates', 'xml1').matchAll(data),
    ].map(([, encoded = '']) =>
      new X509Certificate(
        Buffer.from(encoded, 'base64'),
      ).fingerprint.replaceAll(':', ''),
    ),
    devices: strings(decoded, 'ProvisionedDevices'),
    expires: new Date(extract(decoded, 'ExpirationDate', 'raw')),
  };
}

const thisMac = (): string =>
  z
    .string()
    .parse(
      /Provisioning UDID: (\S+)/.exec(
        run('/usr/sbin/system_profiler', ['SPHardwareDataType']),
      )?.[1],
    );

// One that cannot be read, such as a distribution profile with no Devices, serves no build and is left out.
export function profilesIn(
  folder: string,
  read: (file: string) => ProvisioningProfile,
): ProvisioningProfile[] {
  if (!existsSync(folder)) return [];

  return readdirSync(folder)
    .filter((name) => name.endsWith('.provisionprofile'))
    .flatMap((name) => {
      const file = path.join(folder, name);

      try {
        return [read(file)];
      } catch (error) {
        console.warn(
          `Skipped the provisioning profile ${file}: ${String(error)}`,
        );

        return [];
      }
    });
}

// Xcode keeps the profiles it makes there; the iOS ones end in .mobileprovision.
export const macProvisioningProfile = (certificates: string[]): Signable =>
  provisioningProfile(profilesIn(profilesFolder, readProfile), {
    certificates,
    device: thisMac(),
    now: new Date(),
  });
