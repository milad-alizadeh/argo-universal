import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keychainSigningIdentities } from './signing-identity';

let directory: string;

interface TeamCertificate {
  pem: string;
  hash: string;
}

// A throwaway certificate of the team, as `security find-certificate -p` prints one.
function teamCertificate(name: string): TeamCertificate {
  const pem = execFileSync(
    '/usr/bin/openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      `/CN=${name}/OU=47PZ65GHW6`,
      '-keyout',
      path.join(directory, `${name}.key`),
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );

  return {
    pem,
    hash: new X509Certificate(pem).fingerprint.replaceAll(':', ''),
  };
}

beforeAll(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'argo-signing-'));
});

afterAll(() => rmSync(directory, { recursive: true, force: true }));

const listed = (hash: string, note = ''): string =>
  `  1) ${hash} "Apple Development: someone@example.com (ZZZZZZZZZZ)"${note}`;

describe('the identity read from the keychain', () => {
  it('is one the keychain calls valid, never an expired one', () => {
    const expired = teamCertificate('expired');
    const current = teamCertificate('current');

    // `security` lists an identity it cannot sign with unless `-v` asks for valid ones.
    const security = (args: string[]): string => {
      if (args[0] === 'find-certificate') return expired.pem + current.pem;
      const valid = listed(current.hash);

      return args.includes('-v')
        ? valid
        : `${listed(expired.hash, ' (CSSMERR_TP_CERT_EXPIRED)')}\n${valid}`;
    };

    expect(keychainSigningIdentities(security)).toEqual([current.hash]);
  });
});
