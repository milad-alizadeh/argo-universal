import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';

/*
 * Fails when React Native's text-measure cache holds its lock while it measures, which freezes iPhones on iOS 27
 * (react/react-native#59613). The fix is patches/react-native@0.88.1.patch until a React Native release ships #59614.
 */
const reactNative = dirname(
  createRequire(import.meta.url).resolve('react-native/package.json'),
);

const out = mkdtempSync(join(tmpdir(), 'argo-text-measure-cache-'));

afterAll(() => rmSync(out, { recursive: true, force: true }));

it('reads the text-measure cache on another thread while a measurement runs', () => {
  const probe = join(out, 'probe');

  execFileSync('/usr/bin/c++', [
    '-std=c++20',
    '-pthread',
    `-I${join(reactNative, 'ReactCommon')}`,
    join(import.meta.dirname, 'text-measure-cache.cpp'),
    '-o',
    probe,
  ]);

  expect(execFileSync(probe, { encoding: 'utf8' }).trim()).toBe('one');
}, 60_000);
