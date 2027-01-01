import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';

export interface McpServerListItem {
  id: string;
  name: string;
  // Who it is connected as, or that it is not connected.
  state: string;
}

export type McpServersLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; servers: McpServerListItem[] };

export interface McpServerListViewProps {
  servers: McpServersLoad;
  onOpenServer: (serverId: string) => void;
}

export const mcpServersLoadFailed: ErrorToast = {
  title: 'Could not load MCP servers',
  message: 'The Server did not send its MCP servers.',
};

// Every MCP server Argo can connect, one row each: its name, then the account this Server is connected to it as.
export function McpServerListView(
  props: McpServerListViewProps,
): React.JSX.Element {
  useErrorToast(
    props.servers.status === 'error' ? mcpServersLoadFailed : undefined,
  );

  return (
    <Screen title="MCP servers">
      <FieldGroup>
        <FieldGroup.Section footer="Connect a service once and Sessions in every Project on this Server can use it.">
          {serverRows(props)}
        </FieldGroup.Section>
      </FieldGroup>
    </Screen>
  );
}

// A failed load keeps the loading row: the toast says why, and the query retries when the Connection reopens.
const serverRows = ({
  servers,
  onOpenServer,
}: McpServerListViewProps): React.JSX.Element | React.JSX.Element[] =>
  servers.status === 'loaded'
    ? servers.servers.map(({ id, name, state }) => (
        <FieldGroup.Link
          key={id}
          title={name}
          value={state}
          onPress={() => onOpenServer(id)}
        />
      ))
    : loadingServers;

const loadingServers = (
  <FieldGroup.Value title="Loading MCP servers…" value="" />
);
