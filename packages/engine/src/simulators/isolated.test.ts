import { homedir } from 'node:os';
import { join } from 'node:path';
import { productCompatibility } from '@repo/contracts/product-identity';
import { expect, it } from 'vitest';
import { isIsolated } from './index';

it('treats only the default home as the Mac’s own, however it is written', () => {
  const home = join(homedir(), productCompatibility.directory);

  expect(isIsolated(`${home}/`, {})).toBe(false);
  expect(isIsolated(home, {})).toBe(false);
  expect(isIsolated(join(homedir(), 'elsewhere', 'server-home'), {})).toBe(
    true,
  );
  expect(isIsolated(home, { VITEST: 'true' })).toBe(true);
});
