import { AddServerScreen } from '@repo/client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type * as React from 'react';
import { pairLinkEnabled, pairLinkIn } from '@/lib/pair-link';

export default function AddServerRoute(): React.JSX.Element {
  const router = useRouter();

  return (
    <AddServerScreen
      onBack={() =>
        router.canGoBack() ? router.back() : router.replace('/settings/servers')
      }
      link={pairLinkIn(useLocalSearchParams(), pairLinkEnabled)}
    />
  );
}
