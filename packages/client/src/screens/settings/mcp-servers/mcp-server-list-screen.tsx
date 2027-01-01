import type * as React from 'react';
import { useNavigate } from '#lib/product/navigation/navigation';
import { McpServerListView } from './mcp-server-list-view';
import { useMcpServersLoad } from './use-mcp-servers';

export function McpServerListScreen(): React.JSX.Element {
  const navigate = useNavigate();

  return (
    <McpServerListView
      servers={useMcpServersLoad()}
      onOpenServer={(serverId) => navigate(`/settings/mcp-servers/${serverId}`)}
    />
  );
}
