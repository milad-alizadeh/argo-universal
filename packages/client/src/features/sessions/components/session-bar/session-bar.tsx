import type { SystemSymbolSource } from '@repo/contracts/kit-symbols';
import type { SessionBarItem } from '@repo/contracts/plugins/session-bar-item';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';

// One Plugin's line on the Session bar, with the name its Workbench card is titled with.
export interface SessionBarEntry {
  pluginId: string;
  pluginName: string;
  icon?: SystemSymbolSource;
  text: string;
  // The tone the line's icon and text are drawn in, such as an Issue's state.
  tone?: SessionBarItem['tone'];
  // The Plugin page the line opens, when it has one.
  path?: string;
  // What takes the line off the Session; a line with it has a "…" menu in the Workbench card.
  detach?: SessionBarItem['detach'];
}

export interface SessionBarProps {
  // The first Plugin's line in Slot order.
  shown: SessionBarEntry;
  // The remaining lines, grouped by Plugin in the Workbench.
  hidden: readonly SessionBarEntry[];
  // Opens a line's Plugin page; a line without one never calls it.
  onOpen: (entry: SessionBarEntry) => void;
  // Runs a line's `detach`; a line without one has no menu.
  onDetach?: (entry: SessionBarEntry) => void;
}

// A line's icon and text, in its tone when it has one, as its Workbench card draws it.
export function SessionBarLine({
  entry,
}: {
  entry: SessionBarEntry;
}): React.JSX.Element {
  return (
    <View className="min-h-6 wide-type:min-h-5 min-w-0 flex-1 flex-row items-center gap-2">
      {entry.icon && <Icon name={entry.icon} tone={entry.tone ?? 'muted'} />}
      <Text role="secondary" tone={entry.tone} numberOfLines={1}>
        {entry.text}
      </Text>
    </View>
  );
}

// A line's spoken Open names whose page it opens.
export const openLabel = (entry: SessionBarEntry): string =>
  `Open ${entry.pluginName}`;
