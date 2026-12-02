import { expect, it } from 'vitest';
import type { RunConfiguration } from './run-configurations';
import { configurationFingerprint } from './run-settings';

const base: RunConfiguration = {
  name: 'expo',
  command: 'expo start',
  cwd: '.',
  env: {},
};

it('keeps the fingerprint of a Run with no app block as it was', () => {
  expect(configurationFingerprint(base)).toBe(
    configurationFingerprint({ ...base, name: 'renamed' }),
  );
});

it('changes when the app build command or root changes, so trust is asked for again', () => {
  const app = { kind: 'expo', platform: 'ios', build: 'pnpm ios' } as const;
  const original = configurationFingerprint({ ...base, app });

  expect(original).not.toBe(configurationFingerprint(base));
  expect(original).not.toBe(
    configurationFingerprint({ ...base, app: { ...app, build: 'rm -rf x' } }),
  );
  expect(original).not.toBe(
    configurationFingerprint({ ...base, app: { ...app, root: 'apps/other' } }),
  );
});
