import { writeCliLauncher, type AcpResourceInput } from '../agents';
import type { BrokerGrant, SessionTokens } from './session-tokens';

export function sessionLaunchPolicy(
  home: string,
  tokens: SessionTokens,
  cliEntry: string,
): NonNullable<AcpResourceInput['sessionAccess']> {
  const launcher = cliLauncherOnce(home, cliEntry);

  return (sessionId, projectId) => {
    const grant = tokens.issue(sessionId, projectId);
    const broker = brokerTokenOnce(tokens, sessionId, projectId);

    return {
      environment: { token: grant.token, home, cliDirectory: launcher() },
      release: () => {
        broker.release();
        grant.release();
      },
      argoTools: grant.argoTools,
      brokerToken: broker.token,
    };
  };
}

/*
 * One broker token per Session, issued only once a Project's managed servers ask for one and held until the
 * Session's own grant goes, so every broker the Agent starts proves the same Session with the same scope.
 */
type BrokerHold = { token: () => string; release: () => void };

function brokerTokenOnce(
  tokens: SessionTokens,
  sessionId: string,
  projectId: string,
): BrokerHold {
  let held: BrokerGrant | undefined;

  const hold = (): BrokerGrant => {
    held ??= tokens.issueBroker(sessionId, projectId);

    return held;
  };

  return { token: () => hold().token, release: () => held?.release() };
}

// Each Engine writes the launcher for its own CLI entry once, at its first private opening.
function cliLauncherOnce(home: string, cliEntry: string): () => string {
  let directory: string | undefined;

  return () => (directory ??= writeCliLauncher(home, cliEntry));
}
