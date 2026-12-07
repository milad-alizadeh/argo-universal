import { describe, expect, it } from 'vitest';
import { appIdentity } from './signing';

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
