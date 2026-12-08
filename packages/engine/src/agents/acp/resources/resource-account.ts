import type { AccountLaunch } from '../../usage-limits/account-refresh';
import type { AuthConnection } from '../account-auth';
import { awaitAcpOpening } from '../connection/client';
import { AcpConnection } from '../connection/connection';
import type { AcpResourceInput } from './resource-types';

// Reaching the Agent's program, which may first install it, takes longer than the account request.
const deadlineMs = 60_000;

type Hooks = ConstructorParameters<typeof AcpConnection>[1];

// Nothing keeps these connections, so none is forgotten or retired when idle.
const unpooled: Pick<Hooks, 'forget' | 'idle'> = {
  forget: (): void => {},
  idle: (): void => {},
};

type Asking = {
  connection: AcpConnection;
  launch: Awaited<ReturnType<AccountLaunch>>;
  signal: AbortSignal;
};

// The connections that read or end a sign-in: each its own process, with no Project, closed once answered.
export class AccountConnections {
  private readonly open = new Set<AcpConnection>();
  private stopped = false;
  public launchOf: AccountLaunch = () =>
    Promise.reject(new Error('No account launch is provided'));
  public constructor(
    private readonly input: AcpResourceInput,
    private readonly hooks: Omit<Hooks, 'forget' | 'idle' | 'accounts'>,
  ) {}
  public readonly use = async <Result>(
    agent: string,
    run: (connection: AuthConnection) => Promise<Result>,
  ): Promise<Result> => {
    const signal = AbortSignal.timeout(deadlineMs);
    const launch = await this.launchOf(agent, signal);

    const hooks = { ...this.hooks, ...unpooled };
    const connection = new AcpConnection(this.input, hooks);

    try {
      return await this.ask({ connection, launch, signal }, run);
    } finally {
      launch.release?.();
      this.open.delete(connection);
      await connection.shutdown();
    }
  };
  private async ask<Result>(
    { connection, launch, signal }: Asking,
    run: (connection: AuthConnection) => Promise<Result>,
  ): Promise<Result> {
    if (this.stopped) throw new Error('ACP resources are stopped');
    this.open.add(connection);
    await awaitAcpOpening(connection.start(launch), signal);

    return awaitAcpOpening(run(connection.accountConnection()), signal);
  }
  public async shutdown(): Promise<void> {
    this.stopped = true;
    await Promise.allSettled(
      [...this.open].map((connection) => connection.shutdown()),
    );
  }
}
