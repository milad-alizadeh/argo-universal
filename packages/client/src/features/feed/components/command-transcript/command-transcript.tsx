import { Button } from '@repo/kit/primitives/actions/button';
import { codeBlockGroup } from '@repo/kit/primitives/content/code';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { trayCardClassName, trayClassName } from '@repo/kit/tray-surface';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Fragment } from 'react';
import { View } from 'react-native';
import {
  type FeedOutputMode,
  useFeedOutputMode,
} from '../../stores/feed-output-mode';
import { type CommandState, commandEntry } from '../../view/command-transcript';
import type { FeedToolCall } from '../../view/feed-view';
import { renderToolCallSlot } from '../replaceable-feed-item';
import { CommandEntryRow } from './command-entry-row';

export interface CommandTranscriptProps {
  // Consecutive commands, oldest first; a single command is a transcript of one.
  calls: FeedToolCall[];
  // Fixes the clock a running command counts from, for stories and tests.
  now?: number;
  // Where the transcript starts outside a Feed, which otherwise decides for every transcript.
  initialOutputMode?: FeedOutputMode;
}

const countWords: [CommandState, string][] = [
  ['failed', 'failed'],
  ['stopped', 'stopped'],
  ['running', 'running'],
  ['waiting', 'running'],
  ['awaiting_approval', 'awaiting approval'],
];

// How the burst stands, said once in the header; a single command says it on its own line instead.
function transcriptSummary(calls: FeedToolCall[]): string | undefined {
  if (calls.length < 2) return undefined;

  const states = calls.map(
    (call) => commandEntry(call.row, call.awaitingApproval).state,
  );

  const counts = new Map<string, number>();

  for (const [state, word] of countWords)
    counts.set(
      word,
      (counts.get(word) ?? 0) + states.filter((s) => s === state).length,
    );

  const parts = [...counts].flatMap(([word, count]) =>
    count > 0 ? [`${count} ${word}`] : [],
  );

  return [`${calls.length} commands`, ...parts].join(' · ');
}

// Switches the whole Feed between commands alone and commands with what they printed.
function OutputModeToggle({
  outputMode,
  setOutputMode,
}: {
  outputMode: FeedOutputMode;
  setOutputMode: (outputMode: FeedOutputMode) => void;
}): React.JSX.Element {
  const expanded = outputMode === 'expanded';

  return (
    <Button
      label={expanded ? 'Hide output' : 'Show output'}
      size="sm"
      variant="text"
      onPress={() => setOutputMode(expanded ? 'compact' : 'expanded')}
    />
  );
}

function TranscriptHeader({
  calls,
  ...toggle
}: {
  calls: FeedToolCall[];
  outputMode: FeedOutputMode;
  setOutputMode: (outputMode: FeedOutputMode) => void;
}): React.JSX.Element {
  const summary = transcriptSummary(calls);

  return (
    <View className="h-8 shrink-0 flex-row items-center gap-2 px-2">
      <Icon name="terminal" tone="muted" size="sm" />
      <Text role="control">Shell</Text>
      {summary ? (
        <View className="min-w-0 shrink">
          <Text role="secondary" tone="muted" numberOfLines={1}>
            {summary}
          </Text>
        </View>
      ) : null}
      <View className="ml-auto">
        <OutputModeToggle {...toggle} />
      </View>
    </View>
  );
}

// Consecutive Shell commands as one terminal transcript: each command on its own line, its output beneath it.
export function CommandTranscript({
  calls,
  now,
  initialOutputMode,
}: CommandTranscriptProps): React.JSX.Element {
  const { outputMode, setOutputMode } = useFeedOutputMode(initialOutputMode);

  return (
    <View
      role="group"
      aria-label="Shell commands"
      className={cn(
        codeBlockGroup,
        trayClassName,
        'w-full max-w-full cursor-auto',
      )}
    >
      <TranscriptHeader
        calls={calls}
        outputMode={outputMode}
        setOutputMode={setOutputMode}
      />
      <View className={cn(trayCardClassName, 'py-1')}>
        {calls.map((call) => (
          <Fragment key={call.row.id}>
            {renderToolCallSlot(call.row, (row) => (
              <CommandEntryRow
                call={{ ...call, row }}
                outputMode={outputMode}
                now={now}
              />
            ))}
          </Fragment>
        ))}
      </View>
    </View>
  );
}
