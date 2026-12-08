import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';

// The team that signs the iOS App, which Apple Handoff needs Argo.app to share (ADR-0076).
export const appleTeam = '47PZ65GHW6';

export const bundleId = 'dev.argo.desktop';

export type KeychainCertificate = Pick<
  X509Certificate,
  'fingerprint' | 'subject'
>;

const listedIdentity = /\) ([0-9A-F]{40}) "Apple Development: /;

// A certificate's team is its organisational unit; the parenthesis in an identity's name is not.
const ofTeam = ({ subject }: KeychainCertificate): boolean =>
  subject.split('\n').includes(`OU=${appleTeam}`);

// The SHA-1 of each identity the keychain can sign with whose certificate is the team's.
export function signingIdentities(
  validIdentities: string,
  certificates: readonly KeychainCertificate[],
): string[] {
  const teams = new Set(
    certificates.flatMap((certificate) =>
      ofTeam(certificate) ? [certificate.fingerprint.replaceAll(':', '')] : [],
    ),
  );

  const identities = validIdentities.split('\n').flatMap((line) => {
    const hash = listedIdentity.exec(line)?.[1];

    return hash !== undefined && teams.has(hash) ? [hash] : [];
  });

  if (identities.length === 0)
    throw new Error(
      `No Apple Development signing identity for team ${appleTeam} is in the keychain, so Argo.app was not built.`,
    );

  return identities;
}

const security = (args: string[]): string =>
  execFileSync('/usr/bin/security', args, { encoding: 'utf8' });

const pem = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

// `-v` lists only what the keychain can sign with: no expired certificate, none without its key.
export const keychainSigningIdentities = (
  run: (args: string[]) => string = security,
): string[] =>
  signingIdentities(
    run(['find-identity', '-v', '-p', 'codesigning']),
    (run(['find-certificate', '-a', '-p']).match(pem) ?? []).map(
      (certificate) => new X509Certificate(certificate),
    ),
  );
