import { RequestError } from '@agentclientprotocol/sdk/unstable';
import type { AgentLaunch } from '../../agent-launch';
import { vendorUsageRefusal } from '../../vendor';

// A Turn refused because the process's account is signed out or its usage is spent.
const refusedForAccount = (cause: RequestError): boolean =>
  cause.code === RequestError.authRequired().code || vendorUsageRefusal(cause);

/*
 * A Session stays on the account it started on (ADR-0080). When that account refuses a Turn after the Agent
 * signed in to another, the failure names both, so the person sees why the new account does not help.
 */
export const explainAccountRefusal = async (
  launch: AgentLaunch,
  cause: Error,
): Promise<Error> => {
  if (!(cause instanceof RequestError) || !refusedForAccount(cause))
    return cause;

  const change = await launch.accountChange?.();

  return change
    ? new RequestError(cause.code, `${cause.message}\n\n${change}`, cause.data)
    : cause;
};
