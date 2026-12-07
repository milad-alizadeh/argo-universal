import { defineConfig } from 'vitest/config';

// The smoke test of the packaged Argo.app. It needs `pnpm build:app` on macOS first, so `pnpm test` leaves it out.
export default defineConfig({
  test: {
    include: ['smoke/*.smoke.ts'],
    testTimeout: 120_000,
    // Quitting the App and then stopping a Supervisor it left can each take their whole grace.
    hookTimeout: 120_000,
    fileParallelism: false,
    expect: { requireAssertions: true },
  },
});
