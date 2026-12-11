import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { findFreePort } from '@repo/mocks/network/free-port';
import { defineBddConfig } from 'playwright-bdd';
import { z } from 'zod';
import type { AppOptions, ServerOptions } from './fixtures';

// CI splits the web suite across runners, as `ARGO_E2E_SHARD=1/3`; it is an env variable so turbo caches each shard apart.
const ShardNumber = z.coerce.number().int().min(1);

const parseShard = (
  value: string | undefined,
): { current: number; total: number } | null => {
  if (value === undefined) return null;
  const [current, total] = value.split('/');

  return {
    current: ShardNumber.parse(current),
    total: ShardNumber.parse(total),
  };
};

const shard = parseShard(process.env.ARGO_E2E_SHARD);

const repositoryRoot = path.resolve(import.meta.dirname, '..');

// A free port per run, so runs in several worktrees never meet; workers inherit it from the runner, which loads this file first.
process.env.ARGO_E2E_WEB_PORT ??= String(await findFreePort());

// These scenarios take real OS focus (app.focus, native dialogs), so a local run skips them; CI, or ARGO_E2E_FOCUS=1, runs them.
const takesFocus = !!process.env.CI || process.env.ARGO_E2E_FOCUS === '1';

const webPort = process.env.ARGO_E2E_WEB_PORT;

const webUrl = `http://127.0.0.1:${webPort}`;

// Metro emits development warnings that the Expo web export omits.
const webDiagnostics = process.env.ARGO_E2E_WEB_DIAGNOSTICS === '1';

const webCommand = webDiagnostics
  ? `CI=1 APP_VARIANT=development EXPO_PUBLIC_ARGO_PAIR_LINK=1 pnpm --filter @repo/universal-app exec expo start --web --offline --port ${webPort}`
  : `APP_VARIANT=development pnpm --filter @repo/universal-app exec expo serve --port ${webPort}`;

export default defineConfig<AppOptions & ServerOptions>({
  // Specs live in one folder per flow, e2e/<flow>/ (AGENTS.md).
  testDir: defineBddConfig({
    features: '**/*.feature',
    steps: 'steps/**/*.ts',
    outputDir: '.features-gen',
  }),
  // The lock queues this run behind any other browser suite on the Mac (docs/agents/storybook.md).
  globalSetup: ['./browser-suite-lock.ts', './engine-bundle.ts'],
  fullyParallel: true,
  shard,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // A test that passes only on retry is a flake: it fails the run on CI, with its trace.
  failOnFlakyTests: !!process.env.CI,
  workers: process.env.CI ? 1 : undefined,
  // A shard writes a blob report that CI merges into one HTML report; never open the report server, so `pnpm test:e2e` ends on failure too.
  reporter: shard ? [['blob'], ['list']] : [['html', { open: 'never' }]],
  use: {
    // The Server binds 127.0.0.1 only, so the App is served there too.
    baseURL: webUrl,

    trace: 'retain-on-first-failure',
  },

  projects: [
    // The Expo web export in Chromium, against each test's own Server; scenarios set their own Frame, so phone width is proven here too (Spec 0011).
    {
      name: 'web',
      grepInvert: /@electron-only/,
      use: { ...devices['Desktop Chrome'], appTarget: 'web' },
    },
    // The desktop App in production mode connects to its fixture Engine; it runs the smoke scenarios only (ADR 0011).
    {
      name: 'electron',
      grep: /@smoke/,
      grepInvert: takesFocus ? /@web-only/ : /@web-only|@needs-focus/,
      use: { appTarget: 'electron' },
    },
  ],

  // The web export; each App has a real Engine with shared external Agent fixtures.
  webServer: [
    {
      name: 'Web',
      command: webCommand,
      ...(webDiagnostics && { timeout: 180_000 }),
      url: webUrl,
      cwd: repositoryRoot,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
  ],
});
