import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { missingSignIn, type GrokCredential } from './grok-credential';
import { grokUnreadableReason } from './grok-reasons';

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

type SignInReading =
  | { kind: 'credential'; credential: GrokCredential }
  | { kind: 'expired' };

const inspectSignIn = (file: string, now: number): SignInReading => {
  const text = readSignInText(file);

  if (typeof text !== 'string') return { kind: 'credential', credential: text };

  const parsed = parsedSignIn(text);

  if (parsed === undefined)
    return { kind: 'credential', credential: unreadable() };

  const entries = datedOf(parsed);
  const token = chosenToken(entries, now);

  if (token !== undefined)
    return { kind: 'credential', credential: { present: true, token } };

  return entries.length > 0
    ? { kind: 'expired' }
    : { kind: 'credential', credential: missingSignIn() };
};

const credentialOfReading = (reading: SignInReading): GrokCredential =>
  reading.kind === 'credential' ? reading.credential : missingSignIn();

// The access token from the sign-in file. A past expires_at is not signed in. refresh_token is never read.
export function readGrokSignIn(file: string, now = Date.now()): GrokCredential {
  return credentialOfReading(inspectSignIn(file, now));
}

export type GrokSignInRefresh = () => Promise<void>;

export async function readOrRefreshGrokSignIn(
  file: string,
  refresh: GrokSignInRefresh,
  now: () => number = Date.now,
): Promise<GrokCredential> {
  const first = inspectSignIn(file, now());

  if (first.kind !== 'expired') return first.credential;

  try {
    await refresh();
  } catch {
    return missingSignIn();
  }

  return readGrokSignIn(file, now());
}
