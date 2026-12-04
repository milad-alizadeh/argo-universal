import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';
import { hasLiquidGlass } from '#kit/native-header';
import { cn } from '#kit/utils';

type FrameProps = { search: ReactNode; footer: ReactNode; children: ReactNode };

// A phone page: the search field above the list, the action below, on the content surface.
export function ScreenFrame(props: FrameProps): ReactElement {
  return (
    <View className={cn('flex-1', !hasLiquidGlass && 'bg-content')}>
      {props.search}
      {props.children}
      {props.footer}
    </View>
  );
}
