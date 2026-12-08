import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepAcceptedApp } from './signed-app';

let output: string;

let app: string;

beforeEach(() => {
  output = mkdtempSync(path.join(tmpdir(), 'argo-built-'));
  app = path.join(output, 'Argo.app');
  mkdirSync(path.join(app, 'Contents'), { recursive: true });
});

afterEach(() => rmSync(output, { recursive: true, force: true }));

const refuse = (): void => {
  throw new Error('It does not open argo:// links.');
};

describe('the app the build leaves behind', () => {
  it('is there when it passes the check', () => {
    keepAcceptedApp(app, () => {});

    expect(existsSync(app)).toBe(true);
  });

  it('is removed when it fails the check, which stops the build', () => {
    expect(() => keepAcceptedApp(app, refuse)).toThrow(
      'It does not open argo:// links.',
    );
    expect(existsSync(app)).toBe(false);
  });
});
