import { useWide } from '@repo/client/size-class';
import { Stack } from 'expo-router';
import { ThemeProvider, useTheme } from 'expo-router/react-navigation';
import type * as React from 'react';
import { Platform } from 'react-native';
import { useNewSessionListeners } from '@/navigation/close-new-session';
import { SectionStack } from '@/navigation/section-stack';

// A page opened directly still has the list below it to go back to on a narrow window.
export const unstable_settings = { anchor: 'index' };

export default function SessionsLayout(): React.JSX.Element {
  const theme = useTheme();
  const keepPreviousPageLaidOut = useWide() && Platform.OS === 'web';

  const stack = (
    <SectionStack section="sessions">
      <Stack.Screen
        name="[id]"
        listeners={useNewSessionListeners()}
        // On desktop, a Session pushed for another Server keeps the previous Feed laid out for Back.
        options={
          keepPreviousPageLaidOut
            ? { presentation: 'transparentModal' }
            : undefined
        }
      />
    </SectionStack>
  );

  if (Platform.OS !== 'web') return stack;

  // The Frame paints the surface shared by the Sessions pages and the glass sidebar.
  return (
    <ThemeProvider
      value={{
        ...theme,
        colors: { ...theme.colors, background: 'transparent' },
      }}
    >
      {stack}
    </ThemeProvider>
  );
}
