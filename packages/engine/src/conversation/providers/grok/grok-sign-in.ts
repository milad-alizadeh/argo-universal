import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { missingSignIn, type GrokCredential } from './grok-credential';
import { grokSignInReason, grokUnreadableReason } from './grok-reasons';

// The sign-in file Grok Build keeps. GROK_HOME overrides the default folder. Never written here.
export function grokSignInFile(environment: NodeJS.ProcessEnv): string {
  const home = environment.GROK_HOME ?? join(homedir(), '.grok');

  return join(home, 'auth.json');
}

const signedInRecord = z.object({
  key: z.string().min(1),
  expires_at: z.string().optional(),
});

const signInFile = z.record(z.string(), signedInRecord);

type Dated = { token: string; expires: number | undefined };

const missingFile = (error: Error): boolean =>
  'code' in error && error.code === 'ENOENT';

const expiryOf = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;

  const parsed = Date.parse(value);

  return Number.isNaN(parsed) ? undefined : parsed;
};

const datedOf = (records: z.infer<typeof signInFile>): Dated[] =>
  Object.values(records).map((record) => ({
    token: record.key,
    expires: expiryOf(record.expires_at),
  }));

// The usable entry with the greatest expires_at. An unparseable expires_at stays usable, and loses to a dated one.
function chosenToken(entries: Dated[], now: number): string | undefined {
  const usable = entries.filter(
    (entry) => entry.expires === undefined || entry.expires > now,
  );

  const dated = usable.flatMap((entry) =>
    entry.expires === undefined
      ? []
      : [{ token: entry.token, expires: entry.expires }],
  );

  if (dated.length > 0) {
    dated.sort((left, right) => right.expires - left.expires);

    return dated[0]?.token;
  }

  return usable[0]?.token;
}

const unreadable = (): GrokCredential => ({
  present: false,
  reason: grokUnreadableReason,
});

const readSignInText = (file: string): string | GrokCredential => {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && missingFile(error)) return missingSignIn();

    return unreadable();
  }
};

const parsedSignIn = (text: string): z.infer<typeof signInFile> | undefined => {
  try {
    const parsed = signInFile.safeParse(JSON.parse(text));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

const credentialFrom = (text: string, now: number): GrokCredential => {
  const parsed = parsedSignIn(text);

  if (parsed === undefined) return unreadable();

  const token = chosenToken(datedOf(parsed), now);

  if (token === undefined) return { present: false, reason: grokSignInReason };

  return { present: true, token };
};

// The access token from the sign-in file. A past expires_at is not signed in. refresh_token is never read.
export function readGrokSignIn(file: string, now = Date.now()): GrokCredential {
  const text = readSignInText(file);

  if (typeof text !== 'string') return text;

  return credentialFrom(text, now);
}
