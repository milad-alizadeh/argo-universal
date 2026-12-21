import type { CreateElicitationResponse } from '@agentclientprotocol/sdk/unstable';
import type {
  AcpResources,
  AcpSessionDestination,
  AcpSessionLease,
} from '../../agents';
import type { DeferredAgentLaunch, InstalledAgents } from '../../agents';
import { requireInstalledAgent, stopAsyncTask } from '../../agents';
import { serverDeviceFacts } from '../../system';
import type { BackgroundWork } from '../background-work';
import type { SessionData } from '../session-data';
import { devicesMarkdown } from '../session-starter';
import type { Shells } from '../shells';
import type { WorkflowRecorder } from '../workflows';
import {
  isWithdrawn,
  createLifetimeDestination,
  type AcpLifetimeEvent,
} from './acp-session-destination';
import { selectSessionOpening } from './acp-session-opening';
import { BackgroundSuggestions } from './follow-up/background-suggestions';
import { AcpSessionRequests } from './requests/acp-session-requests';

export type { AcpLifetimeEvent } from './acp-session-destination';

export type AcpSessionDependencies = {
  resources: AcpResources;
  installedAgents: InstalledAgents;
};

type SendLifetimeEvent = (event: AcpLifetimeEvent) => void;

// What the Session runs beside its Turns, each told what the Agent reports.
export type SessionWork = {
  shells?: Shells;
  workflows?: WorkflowRecorder;
  background?: BackgroundWork;
};

export class AcpSessionLifetime {
  private readonly suggestions = new BackgroundSuggestions();
  private readonly bound = Promise.withResolvers<SendLifetimeEvent>();
  private readonly controller = new AbortController();
  private readonly registration = Promise.withResolvers<void>();
  private opening: Promise<AcpSessionLease> | undefined;
  private closing: Promise<void> | undefined;
  private lease: AcpSessionLease | undefined;
  private attached = false;
  private readonly requests: AcpSessionRequests;
  public constructor(
    private readonly dependencies: AcpSessionDependencies | undefined,
    createId: () => string,
    private readonly work: SessionWork = {},
  ) {
    this.requests = new AcpSessionRequests(createId);
  }
  public bind(sendBack: SendLifetimeEvent): () => void {
    this.attached = true;
    this.bound.resolve(sendBack);

    return () => {
      this.attached = false;
      void this.close().catch(() => {});
    };
  }
  private createSessionDestination(
    sendBack: SendLifetimeEvent,
  ): AcpSessionDestination {
    const destination = createLifetimeDestination(this.requests, (event) => {
      if (event.type === 'acp.update')
        this.suggestions.observe(event.notification);

      if (this.attached) sendBack(event);
    });

    return this.attachBackgroundWork(
      this.attachWorkflows(
        this.attachShells({
          ...destination,
          registrationFinished: this.registration.promise,
        }),
      ),
    );
  }
  private attachBackgroundWork(
    destination: AcpSessionDestination,
  ): AcpSessionDestination {
    return this.work.background?.attach(destination) ?? destination;
  }
  private attachWorkflows(
    destination: AcpSessionDestination,
  ): AcpSessionDestination {
    return this.work.workflows?.attach(destination) ?? destination;
  }
  private attachShells(
    destination: AcpSessionDestination,
  ): AcpSessionDestination {
    return this.work.shells?.attach(destination) ?? destination;
  }
  public followUpSuggestions = (): BackgroundSuggestions => this.suggestions;
  // A Turn that starts ends the wait for one after background work.
  public turnStarted(): void {
    this.work.background?.turnStarted();
  }
  public get signal(): AbortSignal {
    return this.controller.signal;
  }
  public finishRegistration(): void {
    this.registration.resolve();
  }

  public open(session: SessionData): Promise<AcpSessionLease> {
    this.opening ??= this.openOwned(session);

    return this.opening;
  }
  // Closes the Agent session on a retired Agent process and loads it on a new one, keeping the Session open.
  public move(session: SessionData): Promise<AcpSessionLease> {
    const previous = this.opening;
    this.opening = this.moveOwned(session, previous);

    return this.opening;
  }
  private async moveOwned(
    session: SessionData,
    previous: Promise<AcpSessionLease> | undefined,
  ): Promise<AcpSessionLease> {
    await (await previous)?.close();

    return this.openOwned(session);
  }
  private async openOwned(session: SessionData): Promise<AcpSessionLease> {
    const destination = this.createSessionDestination(await this.bound.promise);

    const launch = await this.launchAgent(session);
    this.lease = await this.openLease(session, launch, destination);
    // Shells run with the connection's launch; Agent messages wait for registration, which follows this open.
    this.configureShells(session, this.lease);

    return this.lease;
  }
  private configureShells(session: SessionData, lease: AcpSessionLease): void {
    this.work.shells?.configure(session, lease.launch, (taskId) =>
      stopAsyncTask(lease, taskId),
    );
  }
  // Open and Retry launch only an Installed Agent; one removed since shows Send's error.
  private launchAgent(session: SessionData): Promise<DeferredAgentLaunch> {
    const { installedAgents } = this.requireDependencies();

    return installedAgents.launch(
      requireInstalledAgent(installedAgents, session.agent),
      session.projectId,
      { signal: this.controller.signal },
    );
  }
  private openLease(
    session: SessionData,
    launch: DeferredAgentLaunch,
    destination: AcpSessionDestination,
  ): Promise<AcpSessionLease> {
    return this.requireDependencies().resources.open({
      launch,
      sessionId: session.sessionId,
      opening: selectSessionOpening(session),
      devices: devicesMarkdown(serverDeviceFacts(), session.startedFrom),
      destination,
      signal: this.controller.signal,
    });
  }
  private requireDependencies(): AcpSessionDependencies {
    if (!this.dependencies) throw new Error('No configured ACP Agent launch');

    return this.dependencies;
  }
  public answerPermission(requestId: string, optionId: string | null): void {
    this.requests.answerPermission(requestId, optionId);
  }
  public answerElicitation(
    requestId: string,
    response: CreateElicitationResponse,
  ): void {
    this.requests.answerElicitation(requestId, response);
  }
  public cancelRequest(requestId: string): void {
    this.requests.cancel(requestId);
  }
  public cancelRequests = (): void => this.requests.cancelAll();
  public close(status: 'lost' | 'stopped' = 'lost'): Promise<void> {
    this.finishRegistration();
    this.requests.cancelAll();
    this.suggestions.cancel();
    this.work.background?.close();
    this.controller.abort();
    this.closing ??= this.closeOwned(status);

    return this.closing;
  }
  // Shells end first: an Agent waiting on one may not answer session/close.
  private async closeOwned(status: 'lost' | 'stopped'): Promise<void> {
    try {
      await this.work.shells?.close(status);
    } finally {
      await this.closeLease();
    }
  }
  private async closeLease(): Promise<void> {
    try {
      await this.closeOpening();
    } catch (error) {
      if (!isWithdrawn(error)) throw error;
    }
  }
  private async closeOpening(): Promise<void> {
    const lease = await this.opening;
    await lease?.close();
  }
}
