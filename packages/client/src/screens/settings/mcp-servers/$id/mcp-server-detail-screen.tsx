import type * as React from 'react';
import { useNavigate } from '#lib/product/navigation/navigation';
import { useServerScope } from '#lib/product/server-scope';
import { McpServerDetailView } from './mcp-server-detail-view';
import { useMcpServerDetail } from './use-mcp-server-detail';

export interface McpServerDetailScreenProps {
  serverId: string;
}

export function McpServerDetailScreen({
  serverId,
}: McpServerDetailScreenProps): React.JSX.Element {
  const navigate = useNavigate();
  const { name, serverDevice } = useServerScope();
  const detail = useMcpServerDetail(serverId);

  return (
    <McpServerDetailView
      serverId={serverId}
      server={detail.server}
      serverDeviceName={name}
      paired={!serverDevice}
      revocation={detail.revocation}
      onConnect={detail.connect}
      onCancel={detail.cancel}
      onDisconnect={detail.disconnect}
      onBack={() => navigate('/settings/mcp-servers')}
    />
  );
}
