import type {
  ConversationAppEndInput,
  ConversationDiagnostics,
  ConversationEndOutput,
  ConversationStartInput,
  ConversationStartOutput,
  ConversationStatus,
  ConversationUpdate,
} from '@repo/contracts';
import type { RpcConnection } from '../rpc';
import type { ConversationDevices } from './conversation-devices';
import type { ConfirmedReadOut } from './conversation-types';
import type { ConversationSessions } from './session-link';
import type { VoiceChoicesPort } from './voice-choices';

// What the App and Operations ask of the Conversation: start it, end it, read it, watch it.
export interface ConversationsPort {
  diagnostics: (input: ConversationDiagnostics, signal: AbortSignal) => void;
  onConfirmedReadOut: (
    handler: (event: ConfirmedReadOut) => void,
  ) => () => void;
  readOutConnection: (
    sessionId: string,
    speakingTurnId?: string,
  ) => AbortSignal | undefined;
  status: () => Promise<ConversationStatus>;
  start: (
    input: ConversationStartInput,
    connection?: AbortSignal,
  ) => Promise<ConversationStartOutput>;
  end: (input: ConversationAppEndInput) => ConversationEndOutput;
  // An Agent ends its Session's call; refused when the Session has no call.
  hangUp: (sessionId?: string) => ConversationEndOutput;
  watch: (
    signal: AbortSignal,
    connection?: Pick<RpcConnection, 'signal'>,
  ) => AsyncGenerator<ConversationStatus>;
  updates: (
    signal: AbortSignal,
    connection?: Pick<RpcConnection, 'signal'>,
  ) => AsyncGenerator<ConversationUpdate>;
  // Gives the call the Sessions it sends Prompts to and listens to.
  attach: (sessions: ConversationSessions) => void;
  // Settings › Conversation: what the person chose and can choose from, and changing it; the next call uses it.
  choices: VoiceChoicesPort;
  // The microphones and speakers of the Apps that can carry a call, read and chosen by Agents and the CLI.
  devices: ConversationDevices;
}
