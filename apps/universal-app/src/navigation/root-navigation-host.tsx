import { BackgroundFreeze } from '@repo/client';
import { Slot } from 'expo-router';
import type { JSX } from 'react';

export function RootNavigationHost(): JSX.Element {
  return (
    <BackgroundFreeze>
      <Slot />
    </BackgroundFreeze>
  );
}
