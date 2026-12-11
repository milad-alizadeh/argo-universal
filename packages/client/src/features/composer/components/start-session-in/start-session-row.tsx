import type * as React from 'react';
import { View } from 'react-native';

interface StartSessionRowProps {
  // The Server's connection dot, or nothing: the gutter keeps its width either way.
  mark?: React.ReactNode;
  children: React.ReactNode;
}

/*
 * One phone row of New Session's choices. The page's inset is a gutter that holds the Server's dot, so the dot sits
 * before the computer glyph without pushing it: every row's glyph and label start in one column.
 */
export function StartSessionRow({
  mark,
  children,
}: StartSessionRowProps): React.JSX.Element {
  return (
    <View className="flex-row items-center pr-4">
      <View className="w-4 shrink-0 items-end">{mark}</View>
      <View className="min-w-0 shrink">{children}</View>
    </View>
  );
}
