// How the Engine starts one Agent program; the ACP module launches it.
export type AgentLaunch = {
  projectId: string;
  agentId: string;
  registryId?: string;
  installationDirectory?: string;
  executable: string;
  version: string;
  args: readonly string[];
  cwd: string;
  env: Readonly<Record<string, string>>;
  authContext: string;
  // The account directory the process runs on, or `default` for the Agent's own (ADR-0080).
  accountHome?: string;
  // Names both accounts once the Agent is signed in to another than this process's, for a refused Turn.
  accountChange?: () => Promise<string | undefined>;
  // Whether the process runs on the account directory new Sessions use; its Usage limits count only then.
  onCurrentAccount?: () => boolean;
  sessionAccess?: {
    token: string;
    home: string;
    cliDirectory: string;
    // Whether the person keeps the checklist on (ADR-0053); on when left out.
    todoList?: boolean;
  };
  release?: () => void;
};

/*
 * What ACP resources are handed to open or sign in an Installed Agent: its
 * command is resolved only to start a new connection. Resources reuse a
 * connection of the same `version` and release the resolved launch once that
 * connection owns its folder.
 */
export type DeferredAgentLaunch = {
  projectId: string;
  agentId: string;
  version: string;
  // The account directory the process will run on; Sessions of different accounts never share a process.
  accountHome?: string;
  // Whether that directory is the one new Sessions use, so a sign-in goes to its process.
  onCurrentAccount?: () => boolean;
  resolve: (signal: AbortSignal) => Promise<AgentLaunch>;
};

export type LoginTerminalProcess = {
  exited: Promise<{ exitCode: number; signal?: number }>;
  write: (input: string) => void;
  resize: (cols: number, rows: number) => void;
  close: () => Promise<void>;
};

export type LaunchLoginTerminal = (
  launch: AgentLaunch,
  output: (text: string) => void,
) => Promise<LoginTerminalProcess>;
