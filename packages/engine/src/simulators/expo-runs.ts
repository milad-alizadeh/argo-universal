import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listenerPortsIn } from '@repo/process/tcp';
import { TRPCError } from '@trpc/server';
import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser';
import { z } from 'zod';
import { runConfigurationsFile } from '../runs/run-configurations';
import { writeRunDraft } from '../runs/write-run-draft';
import type { MetroLink, PlayTarget, RunSaver } from './play-ports';

const pollEveryMs = 500;

const connectTimeoutMs = 90_000;

// What Metro's inspector lists for each app connected to it: the Hermes debug targets.
const Targets = z.array(
  z.object({
    description: z.string().optional(),
    appId: z.string().optional(),
    deviceName: z.string().optional(),
  }),
);

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

type InspectorTarget = z.output<typeof Targets>[number];

/*
 * Whether Metro lists the app. Targets that name their device are matched by name, so the same app on another device is not this
 * one; when none names its device, the app listed under its bundle id is the one.
 */
export function listsApp(
  targets: InspectorTarget[],
  { bundleId, deviceName }: { bundleId: string; deviceName?: string },
): boolean {
  const ofApp = targets.filter(
    (target) => target.description === bundleId || target.appId === bundleId,
  );

  const named = ofApp.filter((target) => target.deviceName !== undefined);

  // Targets that name their device decide by name; the bundle id alone decides only when none does, or no device was asked for.
  return deviceName !== undefined && named.length > 0
    ? named.some((target) => target.deviceName === deviceName)
    : ofApp.length > 0;
}

interface Looking {
  port: number;
  bundleId: string;
  deviceName?: string;
  signal?: AbortSignal;
}

const lookMs = 2_000;

type InspectorLook =
  | { kind: 'connected' | 'waiting' }
  | { kind: 'unavailable'; reason: string };

const connectedNow = async ({
  port,
  bundleId,
  deviceName,
  signal,
}: Looking): Promise<InspectorLook> => {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      redirect: 'manual',
      signal: AbortSignal.any([
        AbortSignal.timeout(lookMs),
        ...(signal ? [signal] : []),
      ]),
    });

    if (!response.ok) {
      await response.body?.cancel();

      return {
        kind: 'unavailable',
        reason: `Metro is not serving its inspector on port ${port} (HTTP ${response.status}).`,
      };
    }

    const targets = Targets.safeParse(await response.json().catch(() => null));

    return targets.success
      ? {
          kind: listsApp(targets.data, { bundleId, deviceName })
            ? 'connected'
            : 'waiting',
        }
      : {
          kind: 'unavailable',
          reason: `Port ${port} did not return a Metro inspector list.`,
        };
  } catch (error) {
    if (
      error instanceof Error &&
      error.cause instanceof Error &&
      'code' in error.cause &&
      error.cause.code === 'ECONNREFUSED'
    )
      return {
        kind: 'unavailable',
        reason: `Metro is not listening on port ${port}.`,
      };

    return {
      kind: 'unavailable',
      reason: `Metro did not answer on port ${port}.`,
    };
  }
};

async function checkOpenPrompt(
  read: NonNullable<Parameters<MetroLink['connected']>[0]['openPrompt']>,
  signal?: AbortSignal,
): Promise<void> {
  const prompt = await read();

  if (prompt && !signal?.aborted)
    throw new Error(
      `${prompt} is waiting for confirmation in the Simulator. Choose Open to continue.`,
    );
}

/*
 * The proof that the development client loaded from this Metro: Metro's own inspector lists the app once it has loaded the
 * bundle and connected, on the device named. Only the port Play was given is asked, so another Checkout's Metro is never
 * consulted for this one's app.
 */
export const inspectorMetroLink: MetroLink = {
  connected: async ({
    timeoutMs = connectTimeoutMs,
    reportUnavailable = timeoutMs > 0,
    openPrompt,
    ...looking
  }) => {
    const deadline = Date.now() + timeoutMs;

    // Asked at least once, so a zero wait is a single look.
    do {
      const result = await connectedNow(looking);

      if (looking.signal?.aborted) return false;

      if (result.kind === 'connected') return true;

      if (reportUnavailable && result.kind === 'unavailable')
        throw new Error(result.reason);

      if (Date.now() >= deadline) break;

      if (openPrompt) await checkOpenPrompt(openPrompt, looking.signal);

      await sleep(pollEveryMs);
    } while (!looking.signal?.aborted);

    return false;
  },
};

// Expo identifies the Checkout it serves in the status response. Probe only listeners in the same app folder.
async function servesApp(port: number, root: string): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/status`, {
      redirect: 'error',
      signal: AbortSignal.timeout(lookMs),
    });

    const matches =
      response.ok &&
      response.headers.get('X-React-Native-Project-Root') === encodeURI(root);

    if (matches) return (await response.text()) === 'packager-status:running';

    await response.body?.cancel();

    return false;
  } catch {
    return false;
  }
}

export async function existingExpoMetro(
  root: string,
): Promise<number | undefined> {
  const ports = await listenerPortsIn(root);

  const matches = await Promise.all(
    [...ports].map(async (port) =>
      (await servesApp(port, root)) ? port : undefined,
    ),
  );

  return matches.find((port) => port !== undefined);
}

const formatting = { insertSpaces: true, tabSize: 2 };

const refusal = (message: string): TRPCError =>
  new TRPCError({ code: 'BAD_REQUEST', message });

// The file with the Run added. A file that does not parse or is not a list of configurations is never rewritten.
const withRun = (
  source: string,
  {
    run,
    kind,
    buildCommand,
  }: Pick<PlayTarget, 'run' | 'kind' | 'buildCommand'>,
): string => {
  const errors: ParseError[] = [];

  // A file that is not there yet is read as empty.
  const parsed: unknown =
    source.trim() === ''
      ? {}
      : parse(source, errors, { allowTrailingComma: true });

  if (errors.length > 0)
    throw refusal(
      `${runConfigurationsFile} is not valid, so the Run was not saved. Fix the file and play again.`,
    );

  const existing = z
    .object({ configurations: z.array(z.unknown()) })
    .safeParse(parsed);

  const empty =
    source.trim() === '' || z.strictObject({}).safeParse(parsed).success;

  if (!existing.success && !empty)
    throw refusal(
      `${runConfigurationsFile} has no "configurations" list, so the Run was not saved. Add the Run to it by hand.`,
    );

  const configuration = {
    name: run.name,
    command: run.draft.command,
    cwd: run.draft.cwd,
    app: { kind, build: buildCommand },
  };

  if (!existing.success)
    return `${JSON.stringify({ configurations: [configuration] }, null, 2)}\n`;

  return applyEdits(
    source,
    modify(
      source,
      ['configurations', existing.data.configurations.length],
      configuration,
      { formattingOptions: formatting, isArrayInsertion: true },
    ),
  );
};

const missing = (error: NodeJS.ErrnoException): boolean =>
  error.code === 'ENOENT';

/*
 * Saves a script or a discovered command as a Run Configuration in the Checkout's `.argo/run.json`, keeping the rest of the
 * file as it was, comments included. The new Run says which toolchain serves the app, Expo or bare React Native, so it is explicit from then on. A file that is
 * not valid is left exactly as it is.
 */
export const runFileSaver: RunSaver = {
  save: async ({ checkoutPath }, target) => {
    const source = await readFile(
      join(checkoutPath, runConfigurationsFile),
      'utf8',
    ).catch((error: NodeJS.ErrnoException) => {
      if (missing(error)) return '';
      throw error;
    });

    await writeRunDraft(checkoutPath, withRun(source, target), source !== '');
  },
};
