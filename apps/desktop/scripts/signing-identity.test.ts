import { describe, expect, it } from 'vitest';
import {
  type KeychainCertificate,
  signingIdentities,
} from './signing-identity';

const otherTeam = 'A'.repeat(40);

const argoDistribution = 'B'.repeat(40);

const argoTeam = 'C'.repeat(40);

// As `security find-identity -v -p codesigning` lists them: the parenthesis is not the team.
const listing = [
  `  1) ${otherTeam} "Apple Development: someone@example.com (47PZ65GHW6)"`,
  `  2) ${argoDistribution} "Apple Distribution: Someone (47PZ65GHW6)"`,
  `  3) ${argoTeam} "Apple Development: someone@example.com (ZZZZZZZZZZ)"`,
  '     3 valid identities found',
].join('\n');

const certificate = (hash: string, team: string): KeychainCertificate => ({
  // As Node writes a certificate's SHA-1 fingerprint.
  fingerprint: (hash.match(/../g) ?? []).join(':'),
  subject: `UID=XXXX\nCN=Someone\nOU=${team}\nO=Someone\nC=GB`,
});

const certificates = [
  certificate(otherTeam, 'QQQQQQQQQQ'),
  certificate(argoDistribution, '47PZ65GHW6'),
  certificate(argoTeam, '47PZ65GHW6'),
];

const missing =
  'No Apple Development signing identity for team 47PZ65GHW6 is in the keychain, so Argo.app was not built.';

describe('the identities that can sign Argo.app', () => {
  it('are the Apple Development ones whose certificate belongs to the team', () => {
    expect(signingIdentities(listing, certificates)).toEqual([argoTeam]);
  });

  it('are all of them, as listed, when the keychain has several for the team', () => {
    const renewed = 'D'.repeat(40);
    const both = `${listing}\n  4) ${renewed} "Apple Development: Someone (YYYYYYYYYY)"`;
    const held = [...certificates, certificate(renewed, '47PZ65GHW6')];

    expect(signingIdentities(both, held)).toEqual([argoTeam, renewed]);
  });

  it('are refused plainly when the keychain has none for the team', () => {
    expect(() => signingIdentities(listing, certificates.slice(0, 2))).toThrow(
      missing,
    );
  });

  // A certificate without its private key, or an expired one, is not listed.
  it('never include a certificate the keychain cannot sign with', () => {
    expect(() =>
      signingIdentities('     0 valid identities found', certificates),
    ).toThrow(missing);
  });
});
