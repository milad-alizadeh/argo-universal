import type { ToolCallUpdate } from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import { List } from '@repo/kit/primitives/lists/list';
import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import type * as React from 'react';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import {
  readLines,
  type ShellLine,
} from '../../../../lib/product/shell-output-lines';
import { useOpenedToolCall } from '../../hooks/full-tool-output-context';
import { commandEntry } from '../../view/command-transcript';
import { terminalLine } from './command-output-text';
import { CommandText } from './command-text';

interface OutputLine {
  key: string;
  spans: ShellLine;
}

// Split once per output, keyed by place, so the List draws only the lines on screen however long the log is.
const outputLines = (output: string): OutputLine[] =>
  readLines(output.replace(/\n$/, '')).lines.map((spans, at) => ({
    key: String(at),
    spans,
  }));

// An empty line keeps a line's height, as a terminal's does.
const Line = memo(function Line({ line }: { line: OutputLine }) {
  return (
    <Text role="code" selectable>
      {line.spans.length === 0 ? ' ' : terminalLine(line.spans)}
    </Text>
  );
});

const renderLine = (line: OutputLine): React.JSX.Element => (
  <Line line={line} />
);

const lineKey = (line: OutputLine): string => line.key;

// As a Background Task's output draws: follows its end while the reader stays there, and loads nothing above.
const outputListProps = {
  testID: 'command-output',
  anchor: 'end',
  alignItemsAtEnd: false,
  maintainVisibleContentPosition: false,
  fit: false,
  renderItem: renderLine,
  keyExtractor: lineKey,
  padding: 4,
} as const;

function NoOutput({ waiting }: { waiting: boolean }): React.JSX.Element {
  return (
    <View className="px-4 py-2">
      <Text role="secondary" tone="muted">
        {waiting ? 'Waiting for output' : 'No output'}
      </Text>
    </View>
  );
}

// Mounted only while open: the whole output is read from its Blob here, and nowhere in the Feed.
function FullOutput({ row }: { row: ToolCallUpdate }): React.JSX.Element {
  const entry = commandEntry(useOpenedToolCall(row));
  const lines = useMemo(() => outputLines(entry.output), [entry.output]);

  return (
    <View className="min-h-0 flex-1 gap-2">
      <View className="px-4">
        <CommandText command={entry.command} />
      </View>
      {entry.output === '' ? (
        <NoOutput waiting={entry.state === 'waiting'} />
      ) : (
        <List
          {...outputListProps}
          accessibilityLabel={`Output of ${entry.command}`}
          items={lines}
        />
      )}
    </View>
  );
}

export interface CommandOutputSheetProps {
  row: ToolCallUpdate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// A command opened in full: a drawer on a phone, a centred sheet on a wider window.
export function CommandOutputSheet(
  props: CommandOutputSheetProps,
): React.JSX.Element {
  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      label="Shell"
      contentScrolls
      detents={['large']}
    >
      {props.open ? <FullOutput row={props.row} /> : null}
    </Sheet>
  );
}
