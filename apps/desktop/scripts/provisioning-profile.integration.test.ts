import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ProvisioningProfile, profilesIn } from './provisioning-profile';

let folder = '';

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'profiles-'));
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

const read = (file: string): ProvisioningProfile => {
  if (file.includes('store')) throw new Error('No value at ProvisionedDevices');

  return {
    file,
    platforms: ['OSX'],
    applicationIdentifier: '47PZ65GHW6.*',
    certificates: [],
    devices: [],
    expires: new Date('2027-01-01T00:00:00Z'),
  };
};

describe('the Mac provisioning profiles Xcode keeps', () => {
  it('are none where Xcode has made no folder for them', () => {
    expect(profilesIn(path.join(folder, 'missing'), read)).toEqual([]);
  });

  // A distribution profile lists no Devices, and must not stop a build another profile serves.
  it('leave out one that cannot be read', () => {
    for (const name of ['store', 'development'])
      writeFileSync(path.join(folder, `${name}.provisionprofile`), '');

    expect(profilesIn(folder, read).map(({ file }) => file)).toEqual([
      path.join(folder, 'development.provisionprofile'),
    ]);
  });
});
