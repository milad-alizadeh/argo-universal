import { defineConfig } from 'vitest/config';

// The smoke test of the packaged Argo.app. It needs `pnpm build:app` on macOS first, so `pnpm test` leaves it out.
export default defineConfig({
  test: {
    include: ['smoke/*.smoke.ts'],
    testTimeout: 120_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    expect: { requireAssertions: true },
  },
});
