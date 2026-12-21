import { join } from 'node:path';
import type { SuggestionModelChoice } from '@repo/contracts';
import { productCompatibility } from '@repo/contracts/product-identity';
import type { AccountUsageReader } from './account-usage-protocol';
import type { AgentLaunch } from './agent-launch';
import {
  claudeAccountProtocol,
  codexAccountProtocol,
  supportsCodexAccount,
} from './vendor-account-protocols';
import {
  claudeAccountId,
  claudeAccountName,
  claudeTranscriptOwner,
} from './vendor-claude-account-store';
import { claudeAccountUsage } from './vendor-claude-account-usage';
import { codexAccountUsage } from './vendor-codex-account-usage';

export const codexUsageBucketId = 'codex';

export const vendorRegistryIds = {
  claude: 'claude-acp',
  codex: 'codex-acp',
  pi: 'pi-acp',
  cursor: 'cursor',
} as const;

// Everything Argo sets for one Agent rather than learning from it over ACP. An Agent with no entry gets none of it.
type VendorDefaults = {
  // Added to every launch environment, over the user's saved one.
  launchEnvironment?: Readonly<Record<string, string>>;
  // Added to every launch environment, under the user's saved one, so the user can change it.
  defaultEnvironment?: Readonly<Record<string, string>>;
  // Terminal sign-in output that means success before the program exits, by method (Zed `conversation_view.rs`).
  terminalSuccess?: Readonly<Record<string, readonly string[]>>;
  // The Agent's own command line program, which shares its sign-in.
  cli?: string;
  // The environment variable whose directory keeps this Agent's account apart from another (ADR-0080).
  accountDirectory?: string;
  // Where the account directory is when that variable is unset, under the user's home folder.
  defaultAccountDirectory?: string;
  // The folder in the account directory that keeps Session transcripts, linked to its account's own store (ADR-0080).
  transcriptDirectory?: string;
  // The vendor's id of the account an account directory is signed in to; none keeps each directory's transcripts apart.
  accountId?: (directory: string | undefined) => Promise<string | undefined>;
  // The account an account directory is signed in to, for a message; none for the Agent's own default directory.
  accountName?: (directory: string | undefined) => Promise<string | undefined>;
  // The account a transcript names on its first line, when the Agent writes one.
  transcriptOwner?: (firstLine: string) => string | undefined;
  // The model that predicts Follow-up suggestions until the user picks one; a value from the Agent's own model list.
  suggestionModel?: SuggestionModelChoice;
  // How the Agent's own Auto-compact takes a token count, so it compacts inside a Turn too; none when it cannot (ADR-0081).
  autoCompactEnvironment?: (
    tokens: number,
  ) => Readonly<Record<string, string>> | undefined;
};

// Claude Code ignores an auto-compact window below this many tokens.
const claudeMinimumAutoCompactWindow = 100_000;

const vendors = new Map<string, VendorDefaults>([
  [
    vendorRegistryIds.claude,
    {
      launchEnvironment: { ANTHROPIC_API_KEY: '' },
      // Claude Code leaves its Artifact tools off when an SDK host starts it (`sdk_default_off`).
      defaultEnvironment: { CLAUDE_CODE_ARTIFACT: '1' },
      terminalSuccess: {
        'claude-login': ['Login successful', 'Type your message'],
      },
      // A suggestion costs about a fiftieth of one on the Session's model, with the same quality (#2150).
      suggestionModel: { type: 'model', value: 'haiku' },
      cli: 'claude',
      accountDirectory: 'CLAUDE_CONFIG_DIR',
      defaultAccountDirectory: '.claude',
      transcriptDirectory: 'projects',
      accountId: claudeAccountId,
      accountName: claudeAccountName,
      transcriptOwner: claudeTranscriptOwner,
      autoCompactEnvironment: (
        tokens,
      ): Readonly<Record<string, string>> | undefined =>
        tokens >= claudeMinimumAutoCompactWindow
          ? { CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(tokens) }
          : undefined,
    },
  ],
  [
    vendorRegistryIds.codex,
    {
      cli: 'codex',
      accountDirectory: 'CODEX_HOME',
      defaultAccountDirectory: '.codex',
      transcriptDirectory: 'sessions',
    },
  ],
]);

const defaultsOf = (registryId: string | undefined): VendorDefaults =>
  vendors.get(registryId ?? '') ?? {};

// What an Agent's saved launch environment starts as when the user installs it; the user may change or clear it. No Agent needs a seed now: the checklist is Argo's own Operations (ADR-0053).
export const seededEnvironment = (
  _registryId: string,
): Readonly<Record<string, string>> => ({});

const piCommand = 'PI_ACP_PI_COMMAND' as const;

const { environment: names, piLauncher } = productCompatibility;

// pi-acp's own variable for the pi it starts, and Argo's for the pi command the person had set there.
type PiSessionEnvironment = { [piCommand]: string } & Partial<
  Record<typeof names.piCommand, string>
>;

// What a Session's Agent process adds beside its access: pi-acp starts pi through Argo's launcher, which runs a pi command the person set.
export function vendorSessionEnvironment(
  launch: Pick<AgentLaunch, 'registryId'>,
  cliDirectory: string,
  launched: NodeJS.ProcessEnv,
): PiSessionEnvironment | undefined {
  if (launch.registryId !== vendorRegistryIds.pi) return undefined;

  const piSession: PiSessionEnvironment = {
    [piCommand]: join(cliDirectory, piLauncher),
  };

  const chosen = launched[piCommand];

  if (chosen) piSession[names.piCommand] = chosen;

  return piSession;
}

export const vendorEnvironment = (
  launch: Pick<AgentLaunch, 'registryId'>,
): Readonly<Record<string, string>> =>
  defaultsOf(launch.registryId).launchEnvironment ?? {};

export const vendorDefaultEnvironment = (
  launch: Pick<AgentLaunch, 'registryId'>,
): Readonly<Record<string, string>> =>
  defaultsOf(launch.registryId).defaultEnvironment ?? {};

// What a launch adds for the Auto-compact count: the Agent's own setting when it has one; Argo compacts the rest at a Turn's end.
export const vendorAutoCompactEnvironment = (
  registryId: string,
  tokens: number | null,
): Readonly<Record<string, string>> =>
  (tokens !== null &&
    defaultsOf(registryId).autoCompactEnvironment?.(tokens)) ||
  {};

export const terminalSuccessPatterns = (
  launch: Pick<AgentLaunch, 'agentId'>,
  methodId: string,
): readonly string[] =>
  defaultsOf(launch.agentId).terminalSuccess?.[methodId] ?? [];

export const accountCliOf = (registryId: string): { cli?: string } => {
  const { cli } = defaultsOf(registryId);

  return cli ? { cli } : {};
};

export const accountDirectoryVariable = (
  registryId: string,
): string | undefined => defaultsOf(registryId).accountDirectory;

export const accountTranscriptsOf = (
  registryId: string,
): { defaultDirectory: string; folder: string } | undefined => {
  const { defaultAccountDirectory, transcriptDirectory } =
    defaultsOf(registryId);

  return defaultAccountDirectory && transcriptDirectory
    ? { defaultDirectory: defaultAccountDirectory, folder: transcriptDirectory }
    : undefined;
};

// What an Agent that names no account id reads for every directory.
const notKnown: string | undefined = undefined;

export const accountIdOf = (
  registryId: string,
  directory: string | undefined,
): Promise<string | undefined> =>
  defaultsOf(registryId).accountId?.(directory) ?? Promise.resolve(notKnown);

// The account an account directory is signed in to, as the person reads it; `undefined` reads the Agent's own default.
export const accountNameOf = (
  registryId: string,
  directory: string | undefined,
): Promise<string | undefined> =>
  defaultsOf(registryId).accountName?.(directory) ?? Promise.resolve(notKnown);

// How the Agent names a transcript's account; none when its transcripts carry no owner.
export const transcriptOwnerOf = (
  registryId: string,
): ((firstLine: string) => string | undefined) | undefined =>
  defaultsOf(registryId).transcriptOwner;

export const defaultSuggestionModel = (
  registryId: string,
): SuggestionModelChoice =>
  defaultsOf(registryId).suggestionModel ?? { type: 'session' };

export {
  vendorRefusalUsageLimits,
  vendorUsageRefusal,
  vendorUsageLimits,
} from './vendor-usage-limits';

type AccountReader = AccountUsageReader & {
  supports: (env: AgentLaunch['env']) => boolean;
};

const accountUsage = new Map<string | undefined, AccountReader>([
  [
    vendorRegistryIds.claude,
    {
      protocol: claudeAccountProtocol,
      decode: claudeAccountUsage,
      supports: (env): boolean => !env.ANTHROPIC_BASE_URL,
    },
  ],
  [
    vendorRegistryIds.codex,
    {
      protocol: codexAccountProtocol,
      decode: (
        response,
        observedAt,
      ): ReturnType<AccountUsageReader['decode']> =>
        codexAccountUsage(response, observedAt, codexUsageBucketId),
      supports: supportsCodexAccount,
    },
  ],
]);

export function accountUsageOf(
  launch: Pick<AgentLaunch, 'registryId' | 'env'>,
): AccountUsageReader | undefined {
  const reader = accountUsage.get(launch.registryId);

  if (!reader) return;

  return reader.supports(launch.env) ? reader : undefined;
}
