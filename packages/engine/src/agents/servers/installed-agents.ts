import {
  SessionOpenFailure,
  type ACPAgent,
  type AgentServerEnvironment,
} from '@repo/contracts';
import type { Database } from '@repo/db';
import { shellEnvironment } from '@repo/process/login-environment';
import { TRPCError } from '@trpc/server';
import { readAutoCompact } from '../../auto-compact';
import { readProjectPath } from '../../projects';
import {
  accountHomeEnvironment,
  beginAnotherAccount,
  accountDirectoryOf,
  currentAccountHome,
  defaultAccountHome,
  onCurrentAccount,
} from '../account/account-home';
import {
  accountHomeOfTranscript,
  linkAccountStore,
  splitSharedTranscripts,
} from '../account/account-stores';
import { accountHomeOfDefaultTranscript } from '../account/default-transcript';
import type { AcpResources } from '../acp';
import type { AgentLaunch, DeferredAgentLaunch } from '../agent-launch';
import { definedEnvironment } from '../launch/agent-environment';
import { getEntryCommand, getRegistryEntry } from '../launch/get-command';
import type { InstallPorts } from '../launch/ports';
import type { CommandInput, RegistryCommand } from '../launch/types';
import type { RegistryActor } from '../registry/registry-machine';
import { accountNameOf, vendorAutoCompactEnvironment } from '../vendor';
import { readAgentServer } from './agent-servers-sql';

// The account directory a Session is pinned to, or the Agent's own default; else its transcript, to find one.
export type SessionAccount = { home?: string; transcript?: string };

// A Registry Agent the user installed on this Server: its agent_servers row.
export type InstalledAgent = { id: string; env: AgentServerEnvironment };

type InstalledAgentAnswer =
  | { installed: true; agent: InstalledAgent }
  | { installed: false; message: string };

/*
 * Which Agents can start Sessions on this Server, and how one starts.
 * The caller decides what an Agent that is not installed means;
 * `launch` reads the Registry version and makes no ACP call; its `resolve`
 * downloads the Agent on first launch.
 */
export type InstalledAgents = {
  installedAgent: (id: string) => InstalledAgentAnswer;
  launch: (
    agent: InstalledAgent,
    projectId: string,
    options: {
      signal: AbortSignal;
      onInstalling?: (progress?: number) => void;
      // The Session's account, so its process runs on the account it started on (ADR-0080).
      account?: SessionAccount;
    },
  ) => Promise<DeferredAgentLaunch>;
  // The Agent's own launch, read at once for its account: no Project, so it runs in the Server's home folder.
  accountLaunch: (
    agent: InstalledAgent,
    signal: AbortSignal,
  ) => Promise<AgentLaunch>;
  // Points new processes at a fresh account directory. A Session already running is left as it is.
  prepareAnotherAccount: (id: string) => Promise<void>;
};

export type InstalledAgentsInput = {
  database: Database;
  home: string;
  registry: RegistryActor;
  resources: Pick<AcpResources, 'isDirectoryInUse'>;
  ports: InstallPorts;
};

// Splits an Agent's shared transcript folders once, before its first process starts (ADR-0080).
const splitOnce = ({
  home,
}: Pick<InstalledAgentsInput, 'home'>): ((agent: string) => Promise<void>) => {
  const splits = new Map<string, Promise<void>>();

  return (agent) => {
    const split = splits.get(agent) ?? splitSharedTranscripts(home, agent);

    splits.set(agent, split);

    return split;
  };
};

/*
 * Readies the account directory a process will use: the shared folders split, and its transcript folder
 * linked to its account's own store.
 */
const readyAccountHome = async (
  input: AgentsInput,
  agent: string,
  accountHome: string,
): Promise<void> => {
  await input.split(agent);

  if (accountHome !== defaultAccountHome)
    await linkAccountStore(input.home, agent, accountHome);
};

export const createInstalledAgents = (
  base: InstalledAgentsInput,
): InstalledAgents => createAgents({ ...base, split: splitOnce(base) });

// What the launches below read, with the split each awaits.
type AgentsInput = InstalledAgentsInput & {
  // Splits an Agent's shared transcript folders, once per Engine.
  split: (agent: string) => Promise<void>;
};

const createAgents = (input: AgentsInput): InstalledAgents => ({
  installedAgent: (id) => {
    const agent = readAgentServer(input.database, id);

    return agent
      ? { installed: true, agent }
      : { installed: false, message: `Agent "${id}" is not installed.` };
  },
  launch: (agent, projectId, options) =>
    launchInstalledAgent(input, { agent, projectId, ...options }),
  accountLaunch: (agent, signal) => launchForAccount(input, agent, signal),
  prepareAnotherAccount: (id) => prepareAnotherAccount(input, id),
});

const launchForAccount = async (
  input: AgentsInput,
  agent: InstalledAgent,
  signal: AbortSignal,
): Promise<AgentLaunch> => {
  const entry = await getRegistryEntry({ ...input, id: agent.id, signal });
  await readyAccountHome(
    input,
    agent.id,
    currentAccountHome(input.home, agent.id),
  );

  // `projectId` names no Project: the launch starts no Session.
  return resolveLaunch(
    input,
    { agent, projectId: '', signal },
    { entry, cwd: input.home },
  );
};

// New Session, Send, open, Retry and sign-in admit only an Installed Agent, and all show this one open failure otherwise.
export const requireInstalledAgent = (
  installedAgents: Pick<InstalledAgents, 'installedAgent'>,
  id: string,
): InstalledAgent => {
  const answer = installedAgents.installedAgent(id);

  if (!answer.installed) throw notInstalledError(answer.message);

  return answer.agent;
};

const notInstalledError = (message: string): TRPCError =>
  new TRPCError({
    code: 'PRECONDITION_FAILED',
    message,
    cause: new SessionOpenFailure({ type: 'failed', message }),
  });

type LaunchSubject = {
  agent: InstalledAgent;
  projectId: string;
  signal: AbortSignal;
  onInstalling?: (progress?: number) => void;
  account?: SessionAccount;
};

/*
 * The account directory a launch uses: the Session's own, else the one that holds its transcript, else the
 * one new Sessions use. A Session never moves to another account by itself (ADR-0080).
 */
const launchAccountHome = async (
  input: InstalledAgentsInput,
  { agent, account }: LaunchSubject,
): Promise<string> => {
  const current = currentAccountHome(input.home, agent.id);

  const found = account?.home
    ? await pinnedAccountHome(input, agent.id, {
        ...account,
        home: account.home,
      })
    : await transcriptAccountHome(input, agent.id, account?.transcript);

  return found ?? current;
};

// Signed in to the same account again, the Session uses the newer sign-in: it is still its own account.
const pinnedAccountHome = async (
  input: InstalledAgentsInput,
  agent: string,
  { home, transcript }: SessionAccount & { home: string },
): Promise<string | undefined> => {
  if (!(await onCurrentAccount(input.home, agent, home))) return home;

  // Two directories of one account share its store, but the Agent's own default has no link to it.
  return home === defaultAccountHome && transcript
    ? accountHomeOfDefaultTranscript(input.home, agent, transcript)
    : undefined;
};

// A Session made before Sessions kept their account is on the one whose store, or default directory, holds its transcript.
const transcriptAccountHome = async (
  input: InstalledAgentsInput,
  agent: string,
  transcript: string | undefined,
): Promise<string | undefined> =>
  transcript
    ? ((await accountHomeOfTranscript(input.home, agent, transcript)) ??
      (await accountHomeOfDefaultTranscript(input.home, agent, transcript)))
    : undefined;

const accountEnvironment = (
  input: InstalledAgentsInput,
  agent: string,
  accountHome: string,
): Record<string, string> =>
  accountHome === defaultAccountHome
    ? {}
    : accountHomeEnvironment(input.home, agent, accountHome);

/*
 * Names the process's account and the one the Agent is now signed in to, when they differ: the Session
 * stays on its own account, so signing in to another does not lift a refusal (ADR-0080).
 */
const accountChange =
  (input: InstalledAgentsInput, agent: string, accountHome: string) =>
  async (): Promise<string | undefined> => {
    if (await onCurrentAccount(input.home, agent, accountHome))
      return undefined;

    const [own, signedIn] = await Promise.all([
      accountNameOf(agent, accountDirectoryOf(accountHome)),
      accountNameOf(
        agent,
        accountDirectoryOf(currentAccountHome(input.home, agent)),
      ),
    ]);

    return `This Session stays on the account it started on, ${own ?? 'an earlier account'}. The Agent is now signed in to ${signedIn ?? 'another account'}, which new Sessions use. To continue here, sign in to ${own ?? 'that account'} again or wait until its limit resets.`;
  };

// The Registry version is read now; the command is resolved only when ACP resources start a connection.
const launchInstalledAgent = async (
  input: AgentsInput,
  subject: LaunchSubject,
): Promise<DeferredAgentLaunch> => {
  const { agent, projectId, signal } = subject;
  const entry = await getRegistryEntry({ ...input, id: agent.id, signal });

  // A sign-in started in Settings names no Project, and runs in the Server's home folder.
  const cwd = projectId
    ? readProjectPath(input.database, projectId)
    : input.home;

  // The split runs first, so a Session made before it finds its account's store.
  await input.split(agent.id);
  const accountHome = await launchAccountHome(input, subject);
  await readyAccountHome(input, agent.id, accountHome);

  return {
    agentId: agent.id,
    projectId,
    version: entry.version,
    accountHome,
    onCurrentAccount: () =>
      currentAccountHome(input.home, agent.id) === accountHome,
    resolve: (resolving) =>
      resolveLaunch(
        input,
        { ...subject, signal: resolving, account: { home: accountHome } },
        { entry, cwd },
      ),
  };
};

const resolveLaunch = async (
  input: InstalledAgentsInput,
  subject: LaunchSubject,
  { entry, cwd }: { entry: ACPAgent; cwd: string },
): Promise<AgentLaunch> => {
  const command = await getEntryCommand(
    await commandInput(input, subject, cwd),
    entry,
  );

  const launch = agentLaunch(command, subject);

  // The account launch and a sign-in name no Session, so they use the account new Sessions use.
  const accountHome =
    subject.account?.home ?? currentAccountHome(input.home, subject.agent.id);

  return {
    ...launch,
    cwd,
    // The person's saved env goes over the Auto-compact count, so a value they set themselves wins.
    env: {
      ...vendorAutoCompactEnvironment(
        subject.agent.id,
        readAutoCompact(input.database).tokens,
      ),
      ...launch.env,
      ...accountEnvironment(input, subject.agent.id, accountHome),
    },
    accountHome,
    accountChange: accountChange(input, subject.agent.id, accountHome),
    onCurrentAccount: () =>
      currentAccountHome(input.home, subject.agent.id) === accountHome,
  };
};

const prepareAnotherAccount = async (
  input: InstalledAgentsInput,
  id: string,
): Promise<void> => {
  const agent = readAgentServer(input.database, id);

  if (!agent) throw notInstalledError(`Agent "${id}" is not installed.`);

  await beginAnotherAccount(input.home, id);
};

// The Project's main Checkout is the Agent's folder and the source of its login-shell env (ADR-0004).
const commandInput = async (
  input: InstalledAgentsInput,
  { agent, signal, onInstalling }: LaunchSubject,
  cwd: string,
): Promise<CommandInput> => ({
  database: input.database,
  registry: input.registry,
  home: input.home,
  id: agent.id,
  ports: installationPorts(input.ports, onInstalling),
  shellEnv: definedEnvironment(await shellEnvironment(cwd)),
  signal,
  isDirectoryInUse: input.resources.isDirectoryInUse,
});

const installationPorts = (
  ports: InstallPorts,
  onInstalling?: (progress?: number) => void,
): InstallPorts => ({
  runTool: (tool) => {
    if (tool.args.includes('install')) onInstalling?.();

    return ports.runTool(tool);
  },
  download: async (url, signal) => {
    onInstalling?.();
    const bytes = await ports.download(url, signal, onInstalling);
    // Extraction and verification have no measurable total.
    onInstalling?.();

    return bytes;
  },
});

// The row's env goes over the Registry distribution's and the vendor module's.
const agentLaunch = (
  command: RegistryCommand,
  { agent, projectId }: LaunchSubject,
): Omit<AgentLaunch, 'cwd'> => ({
  executable: command.executable,
  args: command.args,
  version: command.version,
  release: command.release,
  env: { ...command.env, ...agent.env },
  installationDirectory: command.directory,
  agentId: agent.id,
  registryId: agent.id,
  projectId,
  authContext: 'local',
});
