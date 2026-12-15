import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  appEntitlements,
  eventKitEntitlements,
  identityEntitlements,
} from './signed-app';
import { appEntitlementsFile } from './signing';

describe('the entitlements file Argo.app is signed with', () => {
  // Only macOS has `plutil`, and only macOS signs.
  it.skipIf(process.platform !== 'darwin')(
    'holds what the check of the built app expects, and nothing else',
    () => {
      const json = execFileSync(
        '/usr/bin/plutil',
        ['-convert', 'json', '-o', '-', appEntitlementsFile],
        { encoding: 'utf8' },
      );

      expect(JSON.parse(json)).toEqual({
        ...Object.fromEntries(
          [...appEntitlements, ...eventKitEntitlements].map((key) => [
            key,
            true,
          ]),
        ),
        ...identityEntitlements,
      });
    },
  );
});
