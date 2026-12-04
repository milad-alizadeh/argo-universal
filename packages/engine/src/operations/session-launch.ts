import { writeCliLauncher, type AcpResourceInput } from '../agents';
import type { SessionTokens } from './session-tokens';

export function sessionLaunchPolicy(
  home: string,
  tokens: SessionTokens,
  cliEntry: string,
): NonNullable<AcpResourceInput['sessionAccess']> {
  const launcher = cliLauncherOnce(home, cliEntry);

  return (sessionId, projectId) => {
    const grant = tokens.issue(sessionId, projectId);

    return {
      environment: { token: grant.token, home, cliDirectory: launcher() },
      release: grant.release,
      argoTools: grant.argoTools,
    };
  };
}

// Each Engine writes the launcher for its own CLI entry once, at its first private opening.
function cliLauncherOnce(home: string, cliEntry: string): () => string {
  let directory: string | undefined;

  return () => (directory ??= writeCliLauncher(home, cliEntry));
}
