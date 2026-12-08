import { setTimeout as sleep } from 'node:timers/promises';
import type { WorkflowRecord } from '@repo/contracts';
import type { Database } from '@repo/db';
import type { AcpSessionDestination, AsyncTaskUpdate } from '../../agents';
import {
  type WriterActorRef,
  writeDatabaseJobAndWaitForCommit,
} from '../../storage';
import { readWorkflowOutputFile, type WorkflowOutput } from './output-file';
import {
  endedState,
  endedWorkflow,
  spawnedWorkflow,
  withProgress,
} from './progress';
import { readRunningWorkflows, WorkflowWriteJob } from './storage';

type StateUpdate = Extract<
  AsyncTaskUpdate,
  { sessionUpdate: 'async_task_state_update' }
>;

export type WorkflowRecorderInput = {
  sessionId: string;
  database: Database;
  writer: WriterActorRef;
  now: () => number;
  failed: (error: Error) => void;
  readOutput?: (path: string) => Promise<WorkflowOutput>;
  wait?: (ms: number) => Promise<void>;
};

// Claude Code reports a workflow's end before it has finished writing the file, so the read waits and tries again.
const millisecondsPerSecond = 1000;

const outputReadDelays = [
  0,
  millisecondsPerSecond / 2,
  millisecondsPerSecond,
  2 * millisecondsPerSecond,
];

const asError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

// Keeps the Session's background workflows as their Agent reports them, one stored row each.
export class WorkflowRecorder {
  private readonly workflows = new Map<string, WorkflowRecord>();
  private pending: Promise<void> = Promise.resolve();
  private readonly collecting = new Set<Promise<void>>();
  public constructor(private readonly input: WorkflowRecorderInput) {}
  // A new Agent connection cannot report a workflow an earlier one started, so those are lost.
  public attach(destination: AcpSessionDestination): AcpSessionDestination {
    this.loseEarlierWorkflows();

    return {
      ...destination,
      asyncTask: (update): void => {
        this.observe(update);
        destination.asyncTask?.(update);
      },
    };
  }
  // Waits for every write, and for output files still being read.
  public async drain(): Promise<void> {
    await Promise.all(this.collecting);
    await this.pending;
  }
  private observe(update: AsyncTaskUpdate): void {
    if (update.sessionUpdate === 'async_task_spawned') {
      if (update.taskType !== 'workflow') return;

      return this.store(
        spawnedWorkflow(this.input.sessionId, update, this.input.now()),
      );
    }

    const record = this.workflows.get(update.asyncTaskId);

    if (!record) return;

    if (update.sessionUpdate === 'async_task_progress')
      return this.store(withProgress(record, update));
    this.end(record, update);
  }
  private end(record: WorkflowRecord, update: StateUpdate): void {
    const state = endedState(update.state);

    if (!state) return;
    this.store(endedWorkflow(record, state, this.input.now()));
    const path = update.outputFilePath;

    if (path) this.track(this.collectOutput(update.asyncTaskId, path));
  }
  private track(collection: Promise<void>): void {
    this.collecting.add(collection);
    void collection.finally(() => this.collecting.delete(collection));
  }
  // A file that never reads keeps the progress the Agent reported; it is no storage failure.
  private async collectOutput(id: string, path: string): Promise<void> {
    const output = await this.readOutput(path);
    const record = this.workflows.get(id);

    if (!output || !record) return;
    const tokens = output.tokens ?? record.tokens;
    this.store({ ...record, tokens, progress: output.progress });
  }
  private async readOutput(path: string): Promise<WorkflowOutput | undefined> {
    const read = this.input.readOutput ?? readWorkflowOutputFile;
    const wait = this.input.wait ?? ((ms: number): Promise<void> => sleep(ms));
    let failure: unknown;

    for (const delay of outputReadDelays) {
      await wait(delay);

      try {
        return await read(path);
      } catch (cause) {
        failure = cause;
      }
    }

    console.error('Workflow output file did not read', path, failure);

    return undefined;
  }
  private loseEarlierWorkflows(): void {
    const { database, sessionId, now } = this.input;
    const stored = readRunningWorkflows(database, sessionId);
    const running = new Map(stored.map((record) => [record.id, record]));

    for (const record of this.workflows.values())
      if (record.state === 'running') running.set(record.id, record);
      else running.delete(record.id);

    for (const record of running.values())
      this.store(endedWorkflow(record, 'lost', now()));
  }
  private store(record: WorkflowRecord): void {
    this.remember(record);
    this.enqueue(() => this.write(record));
  }
  private remember(record: WorkflowRecord): void {
    this.workflows.set(record.id, record);
  }
  private write(record: WorkflowRecord): Promise<void> {
    return writeDatabaseJobAndWaitForCommit(
      this.input.writer,
      new WorkflowWriteJob(record),
      true,
    );
  }
  private enqueue(work: () => Promise<void>): void {
    this.pending = this.pending
      .then(work)
      .catch((cause: unknown) => this.input.failed(asError(cause)));
  }
}
