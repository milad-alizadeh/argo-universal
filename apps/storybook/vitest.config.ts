import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineProject } from 'vitest/config';

// Above the largest waitFor budget (15 s), so a slow waitFor fails with its own message.
const STORY_TEST_TIMEOUT_MS = 30_000;

// A loaded Mac took 237 s with 2 pages versus 292 s with 4, using 1.2 GB less memory; CI uses the same page budget.
const BROWSER_WORKERS = 2;

// The viewport most stories ask for: settleLayout('wide') in @repo/kit/mocks/story-layout, so the common story needs no resize.
const STORY_VIEWPORT = { width: 1440, height: 844 };

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineProject({
  plugins: [
    /*
     * The plugin will run tests for the stories defined in your Storybook config
     * See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
     */
    storybookTest({
      configDir: `${import.meta.dirname}/.storybook`,
      storybookUrl: process.env.STORYBOOK_URL ?? 'http://localhost:6006',
      tags: { exclude: ['third-party'] },
    }),
  ],
  test: {
    name: 'storybook',
    // ARGO_SHARD_PROBE=1 turns on the failure probe in vitest.setup.ts.
    env: { ARGO_SHARD_PROBE: process.env.ARGO_SHARD_PROBE ?? '' },
    maxWorkers: BROWSER_WORKERS,
    testTimeout: STORY_TEST_TIMEOUT_MS,
    // Zero retries: a flaky story fails like a flaky end-to-end test.
    retry: 0,
    sequence: { groupOrder: 1 },
    // One browser suite at a time on this Mac; others queue (docs/agents/storybook.md).
    globalSetup: ['./vitest.global-setup.ts'],
    setupFiles: ['./vitest.setup.ts'],
    browser: {
      enabled: true,
      headless: true,
      viewport: STORY_VIEWPORT,
      provider: playwright({
        launchOptions: {
          args: [
            // Audio and Video stories start playback from synthetic events.
            '--autoplay-policy=no-user-gesture-required',
            // Conversation rim stories need WebGL even on runners without a GPU.
            '--enable-unsafe-swiftshader',
            ...(process.platform === 'linux'
              ? ['--use-gl=angle', '--use-angle=swiftshader-webgl']
              : []),
          ],
        },
      }),
      instances: [{ browser: 'chromium' }],
    },
  },
});
