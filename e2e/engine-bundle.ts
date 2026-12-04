import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'rolldown';

const serverDirectory = path.resolve(import.meta.dirname, '../apps/server');

// Every test starts its own Engine; one bundle per run starts it in about half the time tsx takes to compile it each time.
export const engineBundlePath = path.join(
  import.meta.dirname,
  '.engine/e2e-engine.mjs',
);

// Code that finds files beside its source, such as migrations, assets and the scripted Agent, keeps its source location in the bundle.
const sourceLocations: Plugin = {
  name: 'source-locations',
  transform: (code, id): string | null =>
    code.includes('import.meta.')
      ? code
          .replaceAll('import.meta.url', JSON.stringify(pathToFileURL(id).href))
          .replaceAll('import.meta.dirname', JSON.stringify(path.dirname(id)))
          .replaceAll('import.meta.filename', JSON.stringify(id))
      : null,
};

// Playwright builds before its workers start. Integration test files can build concurrently.
export default async function bundleEngine(): Promise<void> {
  const directory = path.dirname(engineBundlePath);
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(path.join(directory, '.build-'));
  const output = path.join(staging, path.basename(engineBundlePath));

  try {
    await build({
      cwd: serverDirectory,
      input: 'mocks/e2e-engine.ts',
      platform: 'node',
      resolve: { mainFields: ['module', 'main'] },
      external: ['node-pty', 'esbuild', '@napi-rs/keyring'],

      logLevel: 'warn',
      plugins: [sourceLocations],
      output: { file: output, format: 'esm' },
    });

    // A worker may be starting the Engine while another one finishes building it.
    await rename(output, engineBundlePath);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
