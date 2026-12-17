import { syntaxRunsText } from '@repo/kit/primitives/content/code';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';
import { commandRuns } from '#lib/product/shell-code';

// The whole command after a muted prompt, wrapped when open, and coloured as bash with any inline program in its own language.
export function CommandText({
  command,
  compact = false,
  children,
}: {
  command: string;
  compact?: boolean;
  // Drawn under the command, aligned with it rather than with the prompt.
  children?: ReactNode;
}): React.JSX.Element {
  const runs = useMemo(() => commandRuns(command), [command]);

  return (
    <View className="min-w-0 flex-row items-start gap-2">
      <Text role="code" tone="muted" aria-hidden>
        $
      </Text>
      {/* Long tokens wrap anywhere; the Text inherits the wrapping from here. */}
      <View className="min-w-0 flex-1 break-words">
        <Text
          role="code"
          numberOfLines={compact ? 1 : undefined}
          selectable
          testID="command-text"
        >
          {syntaxRunsText(runs)}
        </Text>
        {children}
      </View>
    </View>
  );
}
