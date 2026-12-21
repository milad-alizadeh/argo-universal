import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

// Part of the vendor module (ADR-0004): where Claude Code names the account a directory and a transcript belong to.

// Claude Code keeps the signed-in account in its directory's `.claude.json`; ACP's account fields are display only.
const ClaudeConfig = z.object({
  oauthAccount: z.object({ accountUuid: z.string().min(1) }),
});

// What the person recognises an account by, for a message only; never a key (ADR-0079).
const ClaudeAccountName = z.object({
  oauthAccount: z.object({
    emailAddress: z.string().min(1),
    organizationName: z.string().optional(),
  }),
});

// Each transcript Claude Code writes starts with the account that owns its Session.
const SessionOwner = z.object({
  type: z.literal('session-owner'),
  accountUuid: z.string().min(1),
});

// Text that holds the schema's value as JSON; text that is not JSON fails like a value that does not match.
const jsonText = <Schema extends z.ZodType>(
  schema: Schema,
): z.ZodType<z.output<Schema>, string> =>
  z
    .string()
    .transform((text, context) => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: 'custom', message: 'Not JSON' });

        return z.NEVER;
      }
    })
    .pipe(schema);

const configFile = '.claude.json';

const readConfigFile = async (file: string): Promise<string | undefined> => {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined;

    throw error;
  }
};

// The Agent's own default directory keeps its config in the home folder.
const configPath = (directory: string | undefined): string =>
  join(directory ?? homedir(), configFile);

export const claudeAccountId = async (
  directory: string | undefined,
): Promise<string | undefined> => {
  const text = await readConfigFile(configPath(directory));

  if (text === undefined) return undefined;

  return jsonText(ClaudeConfig).safeParse(text).data?.oauthAccount.accountUuid;
};

// The account an account directory is signed in to, as `email (organization)`; the Agent's own default keeps it in the home folder.
export const claudeAccountName = async (
  directory: string | undefined,
): Promise<string | undefined> => {
  const text = await readConfigFile(configPath(directory));

  if (text === undefined) return undefined;

  const account =
    jsonText(ClaudeAccountName).safeParse(text).data?.oauthAccount;

  if (!account) return undefined;

  return account.organizationName
    ? `${account.emailAddress} (${account.organizationName})`
    : account.emailAddress;
};

export const claudeTranscriptOwner = (firstLine: string): string | undefined =>
  jsonText(SessionOwner).safeParse(firstLine).data?.accountUuid;
