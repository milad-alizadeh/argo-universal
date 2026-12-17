import { authenticationFailed } from './auth-failure';

export { authenticationFailed } from './auth-failure';

import type {
  AgentAuthChange,
  AgentAuthenticateOutput,
  AgentAuthState,
  AgentAuthTerminalInput,
  AgentAuthTerminalFrame,
} from '@repo/contracts';
import type { RpcIdentity } from '../../rpc';
import {
  publicAuthenticationMethod,
  type AuthenticationMethod,
} from '../acp/auth-methods';
import { pairedDeviceMethod } from '../acp/connection/vendor-initialization';
import { authenticationDescription, isAuthRequired } from '../acp/open-error';
import type { AgentLaunch, LaunchLoginTerminal } from '../agent-launch';
import { AuthTerminal } from './terminal-auth';
import { terminalMethodLaunch } from './terminal-program';

type AuthenticationInput = {
  launch: AgentLaunch;
  methods: AuthenticationMethod[];
  authenticate: (methodId: string) => Promise<void>;
  drop: () => void;
  settled: (outcome: AgentAuthenticateOutput) => void;
  changed: (change: AgentAuthChange) => void;
  launchTerminal?: LaunchLoginTerminal;
};

/*
 * Claude Code's `auth login` hands its page to the browser `BROWSER` names, else the Server Device's own.
 * For a Paired Device that browser is out of the person's reach, so it is a command that opens nothing,
 * and the Device opens the link the program prints instead.
 */
const opensNothing = { BROWSER: 'true' };

// Who asked for a sign-in: the Server Device, or a Paired Device the person is using somewhere else.
export type SignInCaller = Pick<RpcIdentity, 'serverDevice'>;

type Attempt = {
  methodId: string;
  controller: AbortController;
  promise: Promise<AgentAuthenticateOutput>;
  terminal: boolean;
};

export class ConnectionAuthentication {
  private pending?: Attempt;
  private outcome: AgentAuthenticateOutput | null = null;
  private description?: string;
  private terminal?: AuthTerminal;
  private closed = false;
  public constructor(private readonly input: AuthenticationInput) {}
  public state(): AgentAuthState {
    const state: AgentAuthState = {
      methods: this.input.methods.map(publicAuthenticationMethod),
      pending: this.pending ? this.pendingState(this.pending) : null,
    };

    if (this.description !== undefined) state.description = this.description;

    return state;
  }
  private pendingState({
    methodId,
    terminal,
  }: Attempt): NonNullable<AgentAuthState['pending']> {
    const url = terminal ? this.terminal?.link() : undefined;

    return url ? { methodId, url } : { methodId };
  }
  // An open or a prompt failed with ACP `auth_required`: every App watching this Agent and Project can offer sign-in.
  public recordRequired(cause: unknown): void {
    if (!isAuthRequired(cause)) return;
    this.description = authenticationDescription(cause);
    this.publish();
  }
  public inheritRequired(description: string | undefined): void {
    if (description !== undefined) this.description = description;
  }
  private publish(): void {
    this.input.changed({ ...this.state(), outcome: this.outcome });
  }
  // The Device that asked, as its Connection proved; a Device that asks while an attempt runs joins it.
  public authenticate(
    methodId: string,
    caller: SignInCaller,
  ): Promise<AgentAuthenticateOutput> {
    return this.pending?.promise ?? this.begin(methodId, caller);
  }
  private begin(
    methodId: string,
    caller: SignInCaller,
  ): Promise<AgentAuthenticateOutput> {
    if (this.closed)
      return Promise.resolve(authenticationFailed('The Agent has stopped'));

    const chosen = caller.serverDevice
      ? methodId
      : pairedDeviceMethod(this.input.launch, methodId);

    const method = this.input.methods.find(
      (candidate) => candidate.id === chosen,
    );

    if (!method)
      return Promise.resolve(
        authenticationFailed('Unknown authentication method'),
      );

    return this.start(method, caller);
  }
  private start(
    method: AuthenticationMethod,
    caller: SignInCaller,
  ): Promise<AgentAuthenticateOutput> {
    const controller = new AbortController();

    const promise = this.run(method, caller, controller.signal)
      .then<AgentAuthenticateOutput>(() => ({ status: 'ok' }))
      .catch(authenticationFailed)
      .then((outcome) => {
        this.settle(outcome);

        return outcome;
      });

    this.rememberAttempt(method, controller, promise);
    this.publish();

    return promise;
  }
  private settle(outcome: AgentAuthenticateOutput): void {
    this.pending = undefined;
    this.outcome = outcome;
    this.publish();
    this.input.settled(outcome);
  }
  private rememberAttempt(
    method: AuthenticationMethod,
    controller: AbortController,
    promise: Promise<AgentAuthenticateOutput>,
  ): void {
    this.pending = {
      methodId: method.id,
      controller,
      promise,
      terminal: method.type === 'terminal',
    };
  }
  private async run(
    method: AuthenticationMethod,
    caller: SignInCaller,
    signal: AbortSignal,
  ): Promise<void> {
    if (method.type === 'terminal')
      return this.runTerminal(method, caller, signal);
    await this.input.authenticate(method.id);
    signal.throwIfAborted();
  }
  private runTerminal(
    method: AuthenticationMethod,
    caller: SignInCaller,
    signal: AbortSignal,
  ): Promise<void> {
    this.terminal = new AuthTerminal(this.input.launchTerminal, () =>
      this.publish(),
    );

    const launch = terminalMethodLaunch(this.input.launch, method);

    return this.terminal.run({
      launch: caller.serverDevice
        ? launch
        : { ...launch, env: { ...launch.env, ...opensNothing } },
      methodId: method.id,
      signal,
    });
  }
  public async cancel(drop = true): Promise<void> {
    const pending = this.pending;

    if (!pending) return;
    pending.controller.abort(new Error('Sign-in cancelled'));
    this.dropProtocol(pending, drop);
    await pending.promise;
  }
  // The connection is stopping: no attempt starts after this, and a running one is cancelled.
  public close(): Promise<void> {
    this.closed = true;

    return this.cancel(false);
  }
  private dropProtocol(pending: Attempt, drop: boolean): void {
    if (!pending.terminal && drop) this.input.drop();
  }
  public readTerminal(cursor: number): AgentAuthTerminalFrame {
    return (
      this.terminal?.read(cursor) ?? { cursor: 0, output: '', closed: true }
    );
  }
  public watchTerminal(
    cursor: number,
    signal: AbortSignal,
  ): AsyncIterable<AgentAuthTerminalFrame> | undefined {
    return this.terminal?.watch(cursor, signal);
  }
  public inputTerminal(input: AgentAuthTerminalInput): void {
    if (!this.terminal) throw new Error('Sign-in terminal is not running');
    this.terminal.input(input);
  }
}
