import { McpServerDetailScreen } from '@repo/client';
import { useLocalSearchParams } from 'expo-router';
import type * as React from 'react';

export default function McpServerRoute(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <McpServerDetailScreen serverId={id} />;
}
