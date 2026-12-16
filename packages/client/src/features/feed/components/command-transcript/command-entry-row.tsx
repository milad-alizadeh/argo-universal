import { Pressable } from '@repo/kit/primitives/actions/pressable';
import { CopyButton } from '@repo/kit/primitives/content/code';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@repo/kit/primitives/layout/collapsible';
import { Chevron } from '@repo/kit/primitives/status/chevron';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { use, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import type { FeedOutputMode } from '../../stores/feed-output-mode';
import {
  type CommandEntry,
  type CommandState,
  commandEntry,
  isCutPreview,
  outputTail,
} from '../../view/command-transcript';
import type { FeedToolCall } from '../../view/feed-view';
import { toolCallTitle } from '../../view/tool-call-title';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { ToolOutput } from '../tool-output';
import { CommandOutputSheet } from './command-output-sheet';
import { ApprovalBand, EntryDetail, StatusMark } from './command-status';
import { CommandText } from './command-text';

// A preview never draws more than this many lines, however long or fast the output grows.
export const previewLines = 8;

export interface CommandEntryRowProps {
  call: FeedToolCall;
  outputMode: FeedOutputMode;
  now?: number;
}

const emptyWords = (state: CommandState): string | undefined => {
  if (state === 'awaiting_approval') return undefined;

  return state === 'waiting' ? 'Waiting for output' : 'No output';
};

function EmptyOutput({
  state,
}: {
  state: CommandState;
}): React.JSX.Element | null {
  const words = emptyWords(state);

  // The line's own meta already says the command waits, so the body shows its words only once it was opened.
  return words ? (
    <Text role="secondary" tone="muted">
      {words}
    </Text>
  ) : null;
}

interface FullLogProps {
  command: string;
  hiddenLines: number;
  // The preview lost lines in its middle, so the count is only the least.
  cut: boolean;
  onOpen: () => void;
}

// Under the output: how much the preview leaves out, and the quiet way to read all of it.
function FullLogLine({
  command,
  hiddenLines,
  cut,
  onOpen,
}: FullLogProps): React.JSX.Element {
  const least = cut ? '+' : '';

  const lines =
    hiddenLines === 1 && !cut
      ? '1 earlier line'
      : `${hiddenLines}${least} earlier lines`;

  return (
    <View className="flex-row flex-wrap items-center gap-x-2">
      {hiddenLines > 0 ? (
        <Text role="secondary" tone="muted">
          {`${lines} ·`}
        </Text>
      ) : null}
      <Pressable
        role="button"
        aria-label={`Open full log: ${command}`}
        onPress={onOpen}
      >
        {/* Quiet, as the Feed's own disclosures are: muted words and their chevron. */}
        {/* One line high, clipping the chevron glyph's box, which reaches past it and would overflow the output's measured height. */}
        <View className="h-5 flex-row items-center gap-0.5 overflow-hidden">
          <Text role="secondary" tone="muted">
            Open full log
          </Text>
          <Chevron direction="right" />
        </View>
      </Pressable>
    </View>
  );
}

interface OutputPreviewProps {
  call: FeedToolCall;
  entry: CommandEntry;
  onOpen: () => void;
}

// The output under its command: the last lines only, so a long or live log never mounts whole in the Feed.
function OutputPreview({
  call,
  entry,
  onOpen,
}: OutputPreviewProps): React.JSX.Element {
  const tail = useMemo(
    () => outputTail(entry.output, previewLines),
    [entry.output],
  );

  return (
    <View
      testID="command-output-preview"
      className={cn(
        'ml-6 gap-1 border-l-2 border-border pl-3',
        entry.state === 'failed' && 'border-danger/40',
      )}
    >
      {entry.output === '' ? (
        <EmptyOutput state={entry.state} />
      ) : (
        <Text
          role="secondary-code"
          tone="muted"
          selectable
          testID="command-output-text"
        >
          {tail.text}
        </Text>
      )}
      {entry.otherContent.length > 0 ? (
        <ToolOutput content={entry.otherContent} row={call.row} />
      ) : null}
      {entry.output === '' ? null : (
        <FullLogLine
          command={entry.command}
          hiddenLines={tail.hiddenLines}
          cut={isCutPreview(entry.output)}
          onOpen={onOpen}
        />
      )}
    </View>
  );
}

// A command's own choice holds until the Feed's output mode changes, which then decides for every command again.
function useOutputShown(
  outputMode: FeedOutputMode,
): [boolean, (shown: boolean) => void] {
  const [state, setState] = useState<{
    outputMode: FeedOutputMode;
    shown?: boolean;
  }>({ outputMode });

  // A switch of output mode, either way, drops the choice made before it.
  if (state.outputMode !== outputMode) setState({ outputMode });

  const shown =
    state.outputMode === outputMode && state.shown !== undefined
      ? state.shown
      : outputMode === 'expanded';

  return [shown, (next) => setState({ outputMode, shown: next })];
}

// The full output opens in a sheet, mounted from the first opening on so it can animate closed.
interface OutputSheet {
  mounted: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}

function useOutputSheet(): OutputSheet {
  const [state, setState] = useState({ mounted: false, open: false });

  return {
    ...state,
    setOpen: (open) => setState({ mounted: true, open }),
  };
}

interface CommandLineProps {
  entry: CommandEntry;
  label: string;
  duration?: string;
}

function CommandSummary(
  props: Pick<CommandLineProps, 'entry' | 'duration'>,
): React.JSX.Element {
  return (
    <View className="min-w-0 flex-1 flex-row items-start gap-2">
      <StatusMark state={props.entry.state} />
      <View className="min-w-0 flex-1">
        <CommandText command={props.entry.command}>
          <EntryDetail entry={props.entry} duration={props.duration} />
        </CommandText>
      </View>
    </View>
  );
}

// The line's one action; the full log opens from under the output.
function CommandActions(
  props: Pick<CommandLineProps, 'entry'>,
): React.JSX.Element {
  return (
    <CopyButton
      value={props.entry.command}
      label="Copy command"
      revealOnHover
    />
  );
}

// The command its group's header already names: the header is its toggle and says what it does, so the line only shows the command.
function TitledCommandLine(
  props: Omit<CommandLineProps, 'label'>,
): React.JSX.Element {
  return (
    <View className="flex-row items-start gap-2">
      <CommandSummary
        entry={{ ...props.entry, description: undefined }}
        duration={props.duration}
      />
      <CommandActions entry={props.entry} />
    </View>
  );
}

function CommandLine(props: CommandLineProps): React.JSX.Element {
  const { entry } = props;

  return (
    <View className="flex-row items-start gap-2">
      <View className="min-w-0 flex-1">
        <CollapsibleTrigger
          // Named as its row always was; the expanded state says whether its output shows.
          aria-label={props.label}
        >
          <CommandSummary entry={entry} duration={props.duration} />
        </CollapsibleTrigger>
      </View>
      <CommandActions entry={entry} />
    </View>
  );
}

// The line above the output: none for a call its group's header names by title alone, as the header already says it.
function EntryLine({
  titled,
  ...props
}: CommandLineProps & { titled: boolean }): React.JSX.Element | null {
  if (!titled) return <CommandLine {...props} />;

  return props.entry.commandReported ? <TitledCommandLine {...props} /> : null;
}

// One command of a transcript: its line, and, while shown, what it printed.
export function CommandEntryRow({
  call,
  outputMode,
  now,
}: CommandEntryRowProps): React.JSX.Element {
  const entry = commandEntry(call.row, call.awaitingApproval);
  const [chosen, setChosen] = useOutputShown(outputMode);
  const sheet = useOutputSheet();
  const duration = useToolCallDuration(call.row, now);
  const open = (): void => sheet.setOpen(true);
  const titled = use(GroupLiveId) === call.row.id;
  const shown = titled || chosen;
  const label = toolCallTitle(call.row, call.awaitingApproval, use(GroupChild));

  // The kit's collapsible animates the output in and out, honours reduced motion, and keeps the Feed's place while it does.
  return (
    <Collapsible open={shown} onOpenChange={setChosen}>
      <View className="gap-1 px-3 py-1" testID="command-entry">
        <EntryLine
          titled={titled}
          entry={entry}
          label={label}
          duration={duration}
        />
        {entry.state === 'awaiting_approval' ? (
          <ApprovalBand duration={duration} />
        ) : null}
        <CollapsibleContent>
          <OutputPreview call={call} entry={entry} onOpen={open} />
        </CollapsibleContent>
        {sheet.mounted ? (
          <CommandOutputSheet
            row={call.row}
            open={sheet.open}
            onOpenChange={sheet.setOpen}
          />
        ) : null}
      </View>
    </Collapsible>
  );
}
