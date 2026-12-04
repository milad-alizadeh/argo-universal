import type {
  RunConfigurationRow,
  RunConfigurationStatus,
  RunDefaultGroup,
  RunLogsResult,
  RunOutput,
  RunOutputCursor,
  RunStartResult,
  RunStatusResult,
  ShellTerminal,
} from '@repo/contracts';
import type { LiveRun } from './live-run';
import type { RunConfigurations } from './run-configurations';
import { readRunFile, requireRunConfiguration } from './run-file';
import { distinctMembers } from './run-groups';
import { readRunOutputTail, runOutputFor } from './run-output';
import { awaitReady } from './run-ready';
import { watchRunOutput, type RunRecording } from './run-replay';
import { configurationFingerprint } from './run-settings';
import type { RunRecord } from './run-store';
import { RunUpdates } from './run-updates';
import type { RunCheckout } from './runs';

type ReadRuns = {
  home: string;
  shells: (checkout: RunCheckout) => ShellTerminal[];
  active: (checkout: RunCheckout) => RunRecord[];
  live: (checkout: RunCheckout, name: string) => LiveRun | undefined;
  record: (checkout: RunCheckout, name: string) => RunRecord | undefined;
};

export type Standing = {
  live: LiveRun | undefined;
  record: RunRecord | undefined;
  output: string | undefined;
};

type OutputRequest = {
  name: string;
  cursor?: RunOutputCursor;
};

const defaultTailCharacters = 4000;

const existingRunTimeoutMs = 60_000;

export const statusOf = (
  record: RunRecord | undefined,
): RunConfigurationStatus => record?.status ?? 'stopped';

const rowOf = (
  record: RunRecord | undefined,
): Omit<RunConfigurationRow, 'name' | 'command'> => ({
  status: statusOf(record),
  port: record?.port ?? null,
  url: record?.url ?? null,
  exitCode: record?.exitCode ?? null,
  startedAt: record?.startedAt ?? null,
});

function defaultGroupOf(
  { default: name, groups }: RunConfigurations,
  rows: RunConfigurationRow[],
): RunDefaultGroup | undefined {
  const group = name === undefined ? undefined : groups[name];

  if (name === undefined || !group) return undefined;
  const members = distinctMembers(group);
  const statuses = new Map(rows.map((row) => [row.name, row]));

  const ready = members
    .map((member) => statuses.get(member))
    .filter((row): row is RunConfigurationRow => row?.status === 'ready');

  return {
    name,
    members,
    readyCount: ready.length,
    url: ready.find((row) => row.url !== null)?.url ?? null,
  };
}

type Configurations = {
  file: Awaited<ReturnType<typeof readRunFile>>;
  error?: string;
};

async function configurationsOf(
  checkout: RunCheckout,
  recover: boolean,
): Promise<Configurations> {
  try {
    return { file: await readRunFile(checkout.checkoutPath) };
  } catch (error) {
    if (!recover) throw error;

    return {
      file: { configurations: [], groups: {} },
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export class RunView {
  private readonly updates = new RunUpdates();

  public constructor(private readonly runs: ReadRuns) {}

  public waitForExisting(
    checkout: RunCheckout,
    name: string,
  ): Promise<RunStartResult> | undefined {
    const run = this.runs.live(checkout, name);

    return run ? awaitReady(run, existingRunTimeoutMs) : undefined;
  }

  // Whether the Run that lives was started from the Run Configuration as the file has it now. No live Run is current by default.
  public async isCurrent(
    checkout: RunCheckout,
    name: string,
  ): Promise<boolean> {
    const live = this.runs.live(checkout, name);

    if (!live) return true;

    const configuration = await requireRunConfiguration(
      checkout.checkoutPath,
      name,
    );

    return live.fingerprint === configurationFingerprint(configuration);
  }

  public async status(
    checkout: RunCheckout,
    watching = false,
  ): Promise<RunStatusResult> {
    const active = this.runs.active(checkout);

    const { file, error: configurationError } = await configurationsOf(
      checkout,
      watching || active.length > 0,
    );

    const configurations = this.configurationRows(checkout, file, active);
    const defaultGroup = defaultGroupOf(file, configurations);
    const shells = this.runs.shells(checkout);

    return {
      configurations,
      ...(file.missing && { configurationMissing: file.missing }),
      ...(configurationError && { configurationError }),
      ...(defaultGroup && { defaultGroup }),
      ...(shells.length > 0 && { shells }),
    };
  }

  private configurationRows(
    checkout: RunCheckout,
    file: RunConfigurations,
    active: readonly RunRecord[],
  ): RunConfigurationRow[] {
    const rows = new Map(
      file.configurations.map(({ name, command }) => [
        name,
        { name, command, ...rowOf(this.runs.record(checkout, name)) },
      ]),
    );

    for (const { name, command, ...record } of active)
      rows.set(name, { name, command, ...rowOf({ name, command, ...record }) });

    return [...rows.values()];
  }

  public watchStatus(
    checkout: RunCheckout,
    signal: AbortSignal,
  ): AsyncIterable<RunStatusResult> {
    return this.updates.watch(
      checkout,
      () => this.status(checkout, true),
      signal,
    );
  }

  public async *watchOutput(
    checkout: RunCheckout,
    { name, cursor }: OutputRequest,
    signal: AbortSignal,
  ): AsyncGenerator<RunOutput> {
    if (signal.aborted) return;

    await this.requireKnownRun(checkout, name);

    yield* watchRunOutput(
      {
        current: () => this.recording(checkout, name),
        listen: (changed) =>
          this.updates.listenToOutput(checkout, name, changed),
      },
      cursor,
      signal,
    );
  }

  public async logs(
    checkout: RunCheckout,
    name: string,
    tail = defaultTailCharacters,
  ): Promise<RunLogsResult> {
    await this.requireKnownRun(checkout, name);
    await this.runs.live(checkout, name)?.flushed();
    const record = this.runs.record(checkout, name);

    return {
      name,
      status: statusOf(record),
      exitCode: record?.exitCode ?? null,
      output: record
        ? await readRunOutputTail(runOutputFor(this.runs.home, record), tail)
        : '',
    };
  }

  // The current Terminal, or its recording if it has exited or is being stopped.
  public async standing(
    checkout: RunCheckout,
    name: string,
  ): Promise<Standing> {
    await this.requireKnownRun(checkout, name);
    const current = this.runs.live(checkout, name);

    if (current?.whenReleased()) await current.flushed();

    const record = this.runs.record(checkout, name);

    return {
      live: current?.whenReleased() ? undefined : current,
      record,
      output: record && runOutputFor(this.runs.home, record),
    };
  }

  public checkoutChanged(checkout: RunCheckout): void {
    this.updates.changed(checkout);
  }

  public changed(record: RunRecord): void {
    this.updates.changed(record);
    this.outputChanged(record);
  }

  public outputChanged(record: RunRecord): void {
    this.updates.outputChanged(record, record.name);
  }

  private async requireKnownRun(
    checkout: RunCheckout,
    name: string,
  ): Promise<void> {
    if (!this.runs.record(checkout, name))
      await requireRunConfiguration(checkout.checkoutPath, name);
  }

  private recording(
    checkout: RunCheckout,
    name: string,
  ): RunRecording | undefined {
    const record = this.runs.record(checkout, name);

    return (
      record && {
        runId: record.id,
        path: runOutputFor(this.runs.home, record),
      }
    );
  }
}
