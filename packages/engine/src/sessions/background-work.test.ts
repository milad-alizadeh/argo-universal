import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AcpSessionDestination, AsyncTaskUpdate } from '../agents';
import { BackgroundWork, backgroundGraceMs } from './background-work';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const destination = (): AcpSessionDestination => ({
  update: (): undefined => undefined,
  failed: vi.fn<AcpSessionDestination['failed']>(),
  requestPermission: vi.fn<AcpSessionDestination['requestPermission']>(),
  createElicitation: vi.fn<AcpSessionDestination['createElicitation']>(),
});

const spawned = (asyncTaskId: string, taskType = 'shell'): AsyncTaskUpdate => ({
  sessionUpdate: 'async_task_spawned',
  asyncTaskId,
  name: asyncTaskId,
  taskType,
});

const ended = (asyncTaskId: string, state = 'completed'): AsyncTaskUpdate => ({
  sessionUpdate: 'async_task_state_update',
  asyncTaskId,
  state,
});

const bash = 'bash-1';

const autonomousTurn = 'autonomous-turn-1';

// What a test reads of a BackgroundWork: what it last reported, and a way to feed it updates.
class Tracked {
  public readonly work: BackgroundWork;
  private readonly reports: boolean[] = [];
  private readonly attached: AcpSessionDestination;

  public constructor() {
    this.work = new BackgroundWork((working): void => {
      this.reports.push(working);
    });

    this.attached = this.work.attach(destination());
  }

  public send(update: AsyncTaskUpdate): void {
    this.attached.asyncTask?.(update);
  }

  public fail(): void {
    this.attached.failed(new Error('Agent exited'));
  }

  public latest(): boolean | undefined {
    return this.reports.at(-1);
  }
}

it('holds the Session working for the grace after its last task ends, then lets it go idle', () => {
  const tracked = new Tracked();

  tracked.send(spawned(bash));
  expect(tracked.latest()).toBe(true);

  tracked.send(ended(bash));
  expect(tracked.latest()).toBe(true);

  vi.advanceTimersByTime(backgroundGraceMs);
  expect(tracked.latest()).toBe(false);
});

it('ends the grace when the Agent starts its own Turn, and waits for none after that Turn', () => {
  const tracked = new Tracked();

  tracked.send(spawned(bash));
  tracked.send(ended(bash));
  tracked.send(spawned(autonomousTurn, 'turn'));
  expect(tracked.latest()).toBe(true);

  vi.advanceTimersByTime(backgroundGraceMs);
  expect(tracked.latest()).toBe(true);

  tracked.send(ended(autonomousTurn));
  expect(tracked.latest()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('ends the grace when a prompted Turn starts', () => {
  const tracked = new Tracked();

  tracked.send(spawned(bash));
  tracked.send(ended(bash));
  tracked.work.turnStarted();
  expect(tracked.latest()).toBe(false);
});

it('keeps a paused task as work and forgets all work when the connection fails', () => {
  const tracked = new Tracked();

  tracked.send(spawned('monitor-1'));
  tracked.send(ended('monitor-1', 'paused'));
  expect(tracked.latest()).toBe(true);

  tracked.fail();
  expect(tracked.latest()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
