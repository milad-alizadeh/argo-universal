import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { applyEdits, modify, parse } from 'jsonc-parser';
import { z } from 'zod';
import { runConfigurationsFile } from '../runs/run-configurations';
import { writeRunDraft } from '../runs/write-run-draft';
import type { MetroLink, MetroRun, RunSaver } from './play-ports';

const pollEveryMs = 500;

const connectTimeoutMs = 90_000;

// What Metro's inspector lists for each app connected to it: the Hermes debug targets.
const Targets = z.array(
  z.object({
    description: z.string().optional(),
    appId: z.string().optional(),
  }),
);

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

const connectedNow = async (
  port: number,
  bundleId: string,
): Promise<boolean> => {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = Targets.safeParse(await response.json());

    return (
      targets.success &&
      targets.data.some(
        ({ description, appId }) =>
          description === bundleId || appId === bundleId,
      )
    );
  } catch {
    // Metro that does not answer yet has no app connected.
    return false;
  }
};

/*
 * The proof that the development client loaded from this Metro: Metro's own inspector lists the app once it has loaded the
 * bundle and connected. Only the port Play was given is asked, so another Checkout's Metro is never consulted.
 */
export const inspectorMetroLink: MetroLink = {
  connected: async ({ port, bundleId, timeoutMs = connectTimeoutMs }) => {
    const deadline = Date.now() + timeoutMs;

    // Asked at least once, so a zero wait is a single look.
    if (await connectedNow(port, bundleId)) return true;

    while (Date.now() < deadline) {
      await sleep(pollEveryMs);

      if (await connectedNow(port, bundleId)) return true;
    }

    return false;
  },
};

const formatting = { insertSpaces: true, tabSize: 2 };

const withRun = (source: string, run: MetroRun): string => {
  const parsed: unknown = parse(source, [], { allowTrailingComma: true });

  const existing = z
    .object({ configurations: z.array(z.unknown()) })
    .safeParse(parsed);

  const configuration = {
    name: run.name,
    command: run.draft.command,
    cwd: run.draft.cwd,
    app: { kind: 'expo' },
  };

  if (!existing.success)
    return `${JSON.stringify({ configurations: [configuration] }, null, 2)}\n`;

  return applyEdits(
    source,
    modify(
      source,
      ['configurations', existing.data.configurations.length],
      configuration,
      {
        formattingOptions: formatting,
        isArrayInsertion: true,
      },
    ),
  );
};

/*
 * Saves a script or a discovered command as a Run Configuration in the Checkout's `.argo/run.json`, keeping the rest of the
 * file as it was, comments included. The new Run says it serves an Expo app, so it is explicit from then on.
 */
export const runFileSaver: RunSaver = {
  save: async ({ checkoutPath }, run) => {
    const source = await readFile(
      join(checkoutPath, runConfigurationsFile),
      'utf8',
    ).catch(() => '{}');

    await writeRunDraft(checkoutPath, withRun(source, run), true);
  },
};
