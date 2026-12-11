import { AddServerScreen } from '@repo/client';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import type * as React from 'react';
import { pairLinkEnabled, pairLinkIn } from '@/lib/pair-link';
import { resetSectionStack } from '@/navigation/reset-section-stack';

export default function AddServerRoute(): React.JSX.Element {
  const router = useRouter();
  const settings = useNavigation('/(root)/(frame)/settings');

  const finish = (): void => {
    const pages = settings.getState();

    if (pages && pages.routes.length > 1)
      resetSectionStack(settings, {
        ...pages,
        index: 0,
        routes: pages.routes.slice(0, 1),
      });

    router.replace('/sessions');
  };

  return (
    <AddServerScreen
      onPaired={finish}
      onBack={() =>
        router.canGoBack() ? router.back() : router.replace('/settings/servers')
      }
      link={pairLinkIn(useLocalSearchParams(), pairLinkEnabled)}
    />
  );
}
