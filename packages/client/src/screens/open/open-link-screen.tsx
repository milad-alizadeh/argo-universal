import { useErrorToast } from '@repo/kit/primitives/overlays/toast';
import { type Href, Redirect, useFocusEffect, useRouter } from 'expo-router';
import type * as React from 'react';
import { useCallback } from 'react';
import { Platform, View } from 'react-native';
import { useOpenLink } from '#features/app-navigation';

interface OpenLinkScreenProps {
  // The `/open` route's catch-all segments: the Server's id, then the destination.
  segments: readonly string[];
  // The link carried a query, which a Screen link never does.
  stray: boolean;
}

type Outcome = ReturnType<typeof useOpenLink>;

const refusal = (
  outcome: Outcome,
): { title: string; message: string } | undefined =>
  outcome.status === 'refused'
    ? { title: 'Link not opened', message: outcome.message }
    : undefined;

// Carry Expo Router's native incoming-link behavior through the resolved landing, including nested stacks.
const nativeLinkOptions = {
  withAnchor: true,
  __internal__popToNavigator: true,
};

function ReturnToFrame({ href }: { href: Href }): null {
  const router = useRouter();

  // The landing route sits above the Frame. Replacing it would leave a second Frame on the root stack.
  useFocusEffect(
    useCallback(
      () => router.dismissTo(href, nativeLinkOptions),
      [router, href],
    ),
  );

  return null;
}

function Landing({ outcome }: { outcome: Outcome }): React.JSX.Element {
  if (outcome.status === 'loading')
    return <View className="flex-1 bg-content" />;

  const href = outcome.status === 'open' ? outcome.href : '/sessions';

  return Platform.OS === 'web' ? (
    <Redirect href={href} />
  ) : (
    <ReturnToFrame href={href} />
  );
}

/*
 * The entry every Screen link reaches: `argo://open/...` on iOS and Android, and `/open/...` on the web's current
 * origin. It opens the Screen it names, or says why not and returns to Sessions. It only navigates.
 */
export function OpenLinkScreen(props: OpenLinkScreenProps): React.JSX.Element {
  const outcome = useOpenLink(props.segments, props.stray);

  useErrorToast(refusal(outcome));

  return <Landing outcome={outcome} />;
}
