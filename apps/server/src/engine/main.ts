import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defaultServerPort } from '@repo/contracts';
import { composeEngine } from '@repo/engine/compose';
import {
  hasIsolatedRuntimeDirectory,
  resolveRuntimeDirectory,
} from '@repo/engine/server-runtime';
import { z } from 'zod';
import packageJson from '../../package.json' with { type: 'json' };
import { firstPartyPluginsDirectory } from './first-party-plugins';
import { reportEngineLoad } from './load-reporter';

const highestPort = 65_535;

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(highestPort)
  .parse(process.env.ARGO_SERVER_PORT ?? defaultServerPort);

const home = resolveRuntimeDirectory();

// Node consumes its watch option before starting the Engine script.
const watchPlugins = process.argv.includes('--watch', 2);

const engine = composeEngine({
  report: reportEngineLoad(),
  cliEntry: fileURLToPath(
    new URL('../../../cli/bin/argo.mjs', import.meta.url),
  ),
  home,
  now: Date.now,
  createId: randomUUID,
  port,
  version: packageJson.version,
  firstPartyPluginsDirectory,
  watchPlugins,
  acceptLinkedDevPlugins: watchPlugins && hasIsolatedRuntimeDirectory(home),
  startedAt: new Date().toISOString(),
});

engine.subscribe({
  complete: (): never => {
    process.exit(engine.getSnapshot().output?.exitCode ?? 1);
  },
  error: (error): never => {
    console.error(`engine: ${String(error)}`);
    process.exit(1);
  },
});

engine.start();
