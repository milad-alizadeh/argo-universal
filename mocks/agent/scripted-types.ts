import type {
  AuthStatusResponse,
  AgentContext,
  CreateTerminalRequest,
  TerminalOutputResponse,
  CreateElicitationRequest,
  InitializeResponse,
  RequestPermissionRequest,
  SessionConfigOption,
  SessionUpdate,
  RequestPermissionResponse,
  CreateElicitationResponse,
  JsonRpcId,
} from '@agentclientprotocol/sdk/unstable';
import type {
  ScriptedResponses,
  ScriptedNotifications,
} from './scripted-responses.ts';
import type { ScriptedSteering } from './scripted-steering.ts';

type SessionElicitation =
  | Omit<
      Extract<CreateElicitationRequest, { mode: 'form'; sessionId: string }>,
      'sessionId'
    >
  | Omit<
      Extract<CreateElicitationRequest, { mode: 'url'; sessionId: string }>,
      'sessionId'
    >;

export type ScriptedStep =
  | {
      type: 'terminal';
      request: Omit<CreateTerminalRequest, 'sessionId'>;
      toolCallId: string;
      completion: 'leave-running' | 'wait-for-exit' | 'kill';
      requiredExitCode?: number;
      outputs?: TerminalOutputResponse[];
    }
  | { type: 'update'; update: SessionUpdate; sessionId?: string }
  | {
      type: 'permission';
      request: Omit<RequestPermissionRequest, 'sessionId'>;
      responses?: RequestPermissionResponse[];
      detached?: boolean;
      signal?: AbortSignal;
    }
  | {
      type: 'elicitation';
      request: SessionElicitation;
      responses?: CreateElicitationResponse[];
      detached?: boolean;
      signal?: AbortSignal;
    }
  | { type: 'wait-for-cancel'; until?: Promise<void> }
  // Ignores cancellation: waits until the Agent's process is released.
  | { type: 'wait-for-release' }
  | {
      type: 'request-elicitation';
      request: Omit<
        Extract<
          CreateElicitationRequest,
          { mode: 'url'; requestId: JsonRpcId }
        >,
        'requestId'
      >;
      responses?: CreateElicitationResponse[];
      signal?: AbortSignal;
    }
  | { type: 'gate'; waitFor: Promise<void>; entered?: { resolve: () => void } }
  | { type: 'yield' }
  | { type: 'parallel'; steps: readonly ScriptedStep[] }
  | { type: 'exit'; code: number; stderr: string }
  | { type: 'hold' }
  | { type: 'fail'; message: string }
  | { type: 'raw'; frame: string };

export type ScriptedCredentials = { signedIn: boolean };

// What `auth/status` answers, shared like the credentials above; `logout` and a sign-in replace it.
export type ScriptedAccount = {
  status: AuthStatusResponse;
  signsInAs?: AuthStatusResponse;
};

export type ScriptedScenario = {
  account?: ScriptedAccount;
  /*
   * The Agent's stored sign-in, shared like a real Agent's credentials: every
   * scripted Agent given the same store sees one sign-in. `session/new` needs
   * auth until it is signed in. With `turns`, a Session opens signed out and
   * each prompt ends `auth_required` with that message until it is signed in.
   */
  authentication?: { credentials: ScriptedCredentials; turns?: string };
  initialize?: InitializeResponse;
  steering?: ScriptedSteering;
  configOptions?: readonly SessionConfigOption[];
  steps: readonly ScriptedStep[];
  // Sent for a new Session once its response has gone out, as an Agent sends its Slash commands.
  afterOpening?: readonly ScriptedStep[];
  resumedSteps?: readonly ScriptedStep[];
  // App E2E may give a Session-token process its own scenario, separate from discovery.
  sessionProcess?: ScriptedScenario;
  // In App E2E, the next process after a failed opening or exit plays this one.
  relaunched?: ScriptedScenario;
  responses?: ScriptedResponses;
  notifications?: ScriptedNotifications;
  sessionIds?: readonly string[];
};

export type ScriptedTurn = {
  sessionId: string;
  client: AgentContext;
  cancelled: Promise<void>;
  isCancelled: () => boolean;
  writeRaw: (frame: string) => Promise<void>;
  closed: Promise<void>;
  released: Promise<void>;
  exit: (code: number, stderr: string) => Promise<void>;
  requestId?: JsonRpcId;
};
