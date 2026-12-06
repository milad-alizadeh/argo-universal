import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PluginTestOptions } from '@argo/plugin-kit/testing';
import { expect, it, onTestFinished } from 'vitest';
import { project, signIn, trackedGitHub } from './journey-fixture';
import { signedInText, signInLabel } from './sign-in-helpers';

type SecretStore = NonNullable<PluginTestOptions['secretStore']>;

// The OS secret store, which outlives a Server restart.
class KeptSecrets implements SecretStore {
  private readonly values = new Map<string, string>();

  get(service: string, account: string): Promise<string | null> {
    return Promise.resolve(
      this.values.get(JSON.stringify([service, account])) ?? null,
    );
  }

  set(service: string, account: string, value: string): Promise<void> {
    this.values.set(JSON.stringify([service, account]), value);

    return Promise.resolve();
  }

  delete(service: string, account: string): Promise<void> {
    this.values.delete(JSON.stringify([service, account]));

    return Promise.resolve();
  }
}

async function restartHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'issue-tracker-restart-'));

  onTestFinished(() => rm(home, { recursive: true, force: true }));

  return home;
}

// Starts a Server twice, which takes more than vitest's default 5s on a busy CI runner.
it('still shows the Account connected after the Server restarts', async () => {
  const home = await restartHome();
  const secretStore = new KeptSecrets();
  const before = await trackedGitHub([project], { home, secretStore });

  await signIn(before);
  await before.test.close();

  const after = await trackedGitHub([project], { home, secretStore });
  const page = await after.test.pages.open({ path: '/sign-in' });

  expect(after.test.accounts.list()).toMatchObject([
    { host: 'api.github.com', label: 'octocat' },
  ]);
  expect(page.findText(signInLabel)).toBeUndefined();
  expect(page.findText(signedInText)).toBeDefined();
}, 20_000);
