import type { ReactElement, ReactNode } from 'react';
import { View } from 'react-native';

export type FieldGroupContentProps = { children: ReactNode };

// A full-width row for a control that needs to measure or draw inside React Native.
export function FieldGroupContent({
  children,
}: FieldGroupContentProps): ReactElement {
  return <View className="w-full min-w-0">{children}</View>;
}
