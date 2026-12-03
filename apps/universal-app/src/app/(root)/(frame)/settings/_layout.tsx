import { useWide } from '@repo/client/size-class';
import { ThemeProvider, useTheme } from 'expo-router/react-navigation';
import type * as React from 'react';
import { Platform } from 'react-native';
import { SectionStack } from '@/navigation/section-stack';

// A page opened directly still has the list below it to go back to on a narrow window.
export const unstable_settings = { anchor: 'index' };

// Each page names itself; the Frame places the pages' list beside the stack on a wide window.
export default function SettingsLayout(): React.JSX.Element {
  const theme = useTheme();
  const wide = useWide();
  const stack = <SectionStack section="settings" />;

  if (Platform.OS !== 'web') return stack;

  // The modal paints one surface behind both the list and the route.
  return (
    <ThemeProvider
      value={{
        ...theme,
        colors: wide
          ? { ...theme.colors, background: 'transparent' }
          : theme.colors,
      }}
    >
      {stack}
    </ThemeProvider>
  );
}
