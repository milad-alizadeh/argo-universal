import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const defaultRefreshTimeoutMs = 10_000;

const grokProgram = (environment: NodeJS.ProcessEnv): string => {
  const home = environment.GROK_HOME ?? join(homedir(), '.grok');
  const bundled = join(home, 'bin', 'grok');

  return existsSync(bundled) ? bundled : 'grok';
};

// Asks the installed Grok Build CLI to refresh its own auth.json; Argo never reads refresh_token or writes the file.
export function refreshGrokCli(
  environment: NodeJS.ProcessEnv,
  timeoutMs = defaultRefreshTimeoutMs,
): Promise<void> {
  return new Promise((resolve) => {
    execFile(
      grokProgram(environment),
      ['models'],
      { env: environment, timeout: timeoutMs },
      () => resolve(),
    );
  });
}
