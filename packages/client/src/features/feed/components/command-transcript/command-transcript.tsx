import { codeBlockGroup } from '@repo/kit/primitives/content/code';
import { trayClassName } from '@repo/kit/tray-surface';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import type { FeedToolCall } from '../../view/feed-view';
import { renderToolCallSlot } from '../replaceable-feed-item';
import { CommandEntryRow } from './command-entry-row';

export interface CommandTranscriptProps {
  // Consecutive commands, oldest first; a single command is a transcript of one.
  calls: FeedToolCall[];
  // Fixes the clock a running command counts from, for stories and tests.
  now?: number;
  // Initial state of each independent disclosure.
  initialOutputMode?: 'compact' | 'expanded';
  // A row or a group's title above each box already carries the command's name, so the box's own line is named for its output.
  underRow?: boolean;
}

export function CommandTranscript({
  calls,
  now,
  initialOutputMode,
  underRow,
}: CommandTranscriptProps): React.JSX.Element {
  return (
    <View className="w-full max-w-full gap-2">
      {calls.map((call) => (
        <View
          key={call.row.id}
          role="group"
          aria-label="Shell"
          className={cn(
            codeBlockGroup,
            trayClassName,
            'w-full max-w-full cursor-auto',
          )}
        >
          {renderToolCallSlot(call.row, (row) => (
            <CommandEntryRow
              call={{ ...call, row }}
              initiallyShown={initialOutputMode === 'expanded'}
              underRow={underRow}
              now={now}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
