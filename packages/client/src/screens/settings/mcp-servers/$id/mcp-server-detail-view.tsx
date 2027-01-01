import type { McpRevocation } from '@repo/contracts/operations';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';
import { useState } from 'react';
import { oneRow } from '../../one-row';
import { mcpServersLoadFailed } from '../mcp-server-list-view';
import { McpDisconnectAlert } from './mcp-disconnect-alert';

export type McpServerState = 'connected' | 'connecting' | 'disconnected';

export type McpServerDetailLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'missing' }
  | {
      status: 'loaded';
      name: string;
      url: string;
      state: McpServerState;
      // The account the service itself named; null when it was never connected or named nobody.
      accountName: string | null;
      // Why the last call to it failed.
      failure: string | null;
      // Agents that take no MCP servers, by name.
      unsupportedAgents: string[];
    };

type LoadedServer = Extract<McpServerDetailLoad, { status: 'loaded' }>;

export interface McpServerDetailViewProps {
  serverId: string;
  server: McpServerDetailLoad;
  // The computer whose browser signs in.
  serverDeviceName: string;
  // This Device is paired with the Server, so it cannot open that browser.
  paired: boolean;
  // What the service said of the tokens the person just disconnected on this page.
  revocation?: McpRevocation;
  onConnect: () => void;
  onCancel: () => void;
  onDisconnect: () => void;
  onBack?: () => void;
}

// One MCP server: who this Server is connected to it as, and Connect, Cancel or Disconnect.
export function McpServerDetailView(
  props: McpServerDetailViewProps,
): React.JSX.Element {
  useErrorToast(
    props.server.status === 'error' ? mcpServersLoadFailed : undefined,
  );

  return (
    <Screen title="MCP server" onBack={props.onBack}>
      <ServerBody {...props} />
    </Screen>
  );
}

function ServerBody(props: McpServerDetailViewProps): React.JSX.Element {
  const { server } = props;

  // A failed load keeps the loading row, as the list does: the toast says why, and the query tries again.
  if (server.status === 'loading' || server.status === 'error')
    return oneRow('Loading the MCP server…');

  if (server.status === 'missing')
    return oneRow(`The Server has no MCP server named ${props.serverId}.`);

  return <LoadedServerBody {...props} server={server} />;
}

type LoadedProps = McpServerDetailViewProps & { server: LoadedServer };

function LoadedServerBody(props: LoadedProps): React.JSX.Element {
  const [open, onOpenChange] = useState(false);
  const { server, onDisconnect } = props;

  return (
    <>
      <FieldGroup>
        {detailsSection(server)}
        {server.state === 'connected'
          ? connectedSections(props, () => onOpenChange(true))
          : signInSection(props)}
      </FieldGroup>
      <McpDisconnectAlert
        {...{ name: server.name, onDisconnect, open, onOpenChange }}
      />
    </>
  );
}

const stateLabels: Record<McpServerState, string> = {
  connected: 'Connected',
  connecting: 'Connecting…',
  disconnected: 'Not connected',
};

// FieldGroup finds its sections by element type, so each is an element built here, not a component.
const detailsSection = (server: LoadedServer): React.JSX.Element => (
  <FieldGroup.Section title={server.name} footer={detailsFooter(server)}>
    <FieldGroup.Value title="Status" value={stateLabels[server.state]} />
    {accountRow(server)}
    <FieldGroup.Value title="Address" value={server.url} />
  </FieldGroup.Section>
);

// A disconnected server keeps the account it was, so the person knows which one to connect again.
function accountRow({
  state,
  accountName,
}: LoadedServer): React.JSX.Element | null {
  if (accountName === null)
    return state === 'connected' ? (
      <FieldGroup.Value title="Account" value="Unknown" />
    ) : null;

  return (
    <FieldGroup.Value
      title={state === 'connected' ? 'Account' : 'Last account'}
      value={accountName}
    />
  );
}

const detailsFooter = (server: LoadedServer): string =>
  [
    usedBy(server.state),
    ...(server.state === 'connected' && server.accountName === null
      ? [`${server.name} did not say which account this is.`]
      : []),
    ...(server.failure === null ? [] : [`Last problem: ${server.failure}`]),
    ...(server.unsupportedAgents.length === 0
      ? []
      : [`Not available to ${server.unsupportedAgents.join(', ')}.`]),
  ].join(' ');

// A Session is given its servers as it opens, so one already open gains nothing until it is resumed.
const usedBy = (state: McpServerState): string =>
  state === 'connected'
    ? 'New and resumed Sessions in every Project on this Server can use every tool this account allows, including ones that make changes.'
    : 'Once connected, new and resumed Sessions in every Project on this Server can use every tool the account allows, including ones that make changes.';

const connectedSections = (
  props: LoadedProps,
  onDisconnectPress: () => void,
): React.JSX.Element => (
  <>
    {signInSection(props)}
    <FieldGroup.Section footer="Disconnecting stops every Session at its next call.">
      <FieldGroup.Link
        title="Disconnect"
        action
        destructive
        onPress={onDisconnectPress}
      />
    </FieldGroup.Section>
  </>
);

/*
 * The browser opens on the computer the Server runs on, so a paired Device is told where to go rather than offered a
 * Connect the Server would refuse (ADR-0065). It can still give up one that is waiting there.
 */
function signInSection(props: LoadedProps): React.JSX.Element {
  const { server, paired, onConnect, onCancel } = props;

  if (server.state === 'connecting')
    return (
      <FieldGroup.Section footer={waitingFooter(props)}>
        <FieldGroup.Link title="Cancel" action onPress={onCancel} />
      </FieldGroup.Section>
    );

  return (
    <FieldGroup.Section footer={connectFooter(props)}>
      {paired ? (
        <FieldGroup.Value title="Connect from" value={props.serverDeviceName} />
      ) : (
        <FieldGroup.Link
          title={
            server.state === 'connected' ? 'Connect another account' : 'Connect'
          }
          action
          onPress={onConnect}
        />
      )}
    </FieldGroup.Section>
  );
}

const waitingFooter = ({ server, serverDeviceName }: LoadedProps): string =>
  `Finish signing in to ${server.name} in the browser on ${serverDeviceName}.`;

function connectFooter(props: LoadedProps): string {
  const { server, paired, revocation, serverDeviceName } = props;

  const where = paired
    ? `Sign-in opens in the browser on ${serverDeviceName}.`
    : 'Sign-in opens in your browser.';

  if (server.state === 'connected')
    return `${where} A new account replaces this one, and open Sessions stop using ${server.name} until you resume them.`;

  return revocation === undefined
    ? where
    : `${revocationLine(server.name, revocation)} ${where}`;
}

// Only the service's own confirmation is told as a revocation; the token is gone from this computer whatever it said.
const revocationLine = (name: string, revocation: McpRevocation): string =>
  revocation === 'confirmed'
    ? `Disconnected, and ${name} confirmed it revoked the sign-in.`
    : `Disconnected, and the sign-in was deleted from this Server. ${name} did not confirm it was revoked, so check your ${name} account settings.`;
