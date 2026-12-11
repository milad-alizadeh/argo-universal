import {
  methods,
  type ClientApp,
  type ClientContext,
  type InitializeResponse,
  type AuthStatusResponse,
} from '@agentclientprotocol/sdk/unstable';
import { AgentAccountState, type AgentAccountIdentity } from '@repo/contracts';
import type { SchemaReader } from './connection/schema-reader';

/*
 * The one module that uses ACP's account methods: `auth/status` and its update are unstable (ADR-0079),
 * and `logout` goes with them. Each is called only when the Agent advertises it in `agentCapabilities.auth`.
 */
export type AuthConnection = {
  agent: ClientContext;
  initialization: InitializeResponse;
  // Checks an `auth/status` answer against the SDK's schema, and counts one it rejects.
  readStatus: SchemaReader<AuthStatusResponse>;
};

export type AuthStatus = Pick<AuthStatusResponse, 'state' | 'accounts'>;

export type AccountReport = {
  state?: AgentAccountState;
  account?: AgentAccountIdentity;
  signOut: boolean;
};

type AccountCapabilities = { logout: boolean; status: boolean };

const capabilities = ({
  initialization,
}: Pick<AuthConnection, 'initialization'>): AccountCapabilities => ({
  logout: initialization.agentCapabilities?.auth?.logout != null,
  status: initialization.agentCapabilities?.auth?.status != null,
});

const identityOf = ({
  accounts = [],
}: AuthStatus): AgentAccountIdentity | undefined => {
  const shown = accounts.find((account) => account.active) ?? accounts[0];

  if (!shown) return undefined;

  return {
    label: shown.label,
    ...(shown.email != null && { email: shown.email }),
    ...(shown.organization != null && { organization: shown.organization }),
  };
};

// A state a newer Agent adds reads as `unknown`.
export const statusReport = (
  status: AuthStatus,
): Pick<AccountReport, 'state' | 'account'> => {
  const state = AgentAccountState.catch('unknown').parse(status.state);
  const account = state === 'authenticated' ? identityOf(status) : undefined;

  return { state, ...(account && { account }) };
};

export async function readAccountReport(
  connection: AuthConnection,
): Promise<AccountReport> {
  const { logout, status } = capabilities(connection);

  if (!status) return { signOut: logout };

  const answer = await connection.agent.request(methods.agent.auth.status, {});

  return {
    ...statusReport(connection.readStatus.parse(answer)),
    signOut: logout,
  };
}

export async function requestSignOut(
  connection: AuthConnection,
): Promise<void> {
  if (!capabilities(connection).logout)
    throw new Error('This Agent does not support signing out');

  await connection.agent.request(methods.agent.logout, {});
}

// The Agent pushes a full snapshot on each connection whenever its sign-in changes; the SDK checks its shape.
export const acceptAuthStatus = (
  app: ClientApp,
  accept: (status: AuthStatus) => void,
): ClientApp =>
  app.onNotification(methods.client.auth.statusUpdate, ({ params }) =>
    accept(params),
  );
