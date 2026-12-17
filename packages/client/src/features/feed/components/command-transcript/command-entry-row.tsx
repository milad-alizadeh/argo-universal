import { Pressable } from '@repo/kit/primitives/actions/pressable';
import { CopyButton } from '@repo/kit/primitives/content/code';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@repo/kit/primitives/layout/collapsible';
import { Chevron } from '@repo/kit/primitives/status/chevron';
import { trayCardClassName } from '@repo/kit/tray-surface';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { use, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useToolCallDuration } from '../../hooks/use-tool-call-duration';
import {
  type CommandEntry,
  type CommandState,
  commandEntry,
  isCutPreview,
  outputTail,
} from '../../view/command-transcript';
import { toolCallFacts } from '../../view/feed-row-facts';
import type { FeedToolCall } from '../../view/feed-view';
import { toolCallTitle } from '../../view/tool-call-title';
import { PermissionOutcome } from '../permission-outcome';
import { GroupChild } from '../tool-call-group/group-child';
import { GroupLiveId } from '../tool-call-group/group-live-id';
import { ToolOutput } from '../tool-output';
import { CommandOutputSheet } from './command-output-sheet';
import { previewText } from './command-output-text';
import { ApprovalBand, EntryDetail, StatusMark } from './command-status';
import { CommandText } from './command-text';

// A preview never draws more than this many lines, however long or fast the output grows.
export const previewLines = 8;

export interface CommandEntryRowProps {
  call: FeedToolCall;
  initiallyShown: boolean;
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
    <Text role="code" tone="muted">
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
        <Text role="code" tone="muted">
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
          <Text role="code" tone="muted">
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

  const preview = useMemo(
    () => previewText(tail.text, tail.hiddenPrefix),
    [tail.text, tail.hiddenPrefix],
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
        <Text role="code" selectable testID="command-output-text">
          {preview}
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
  shown: boolean;
  duration?: string;
}

function CommandSummary(
  props: Pick<CommandLineProps, 'entry' | 'duration' | 'shown'>,
): React.JSX.Element {
  return (
    <View className="min-w-0 flex-1 flex-row items-start gap-2">
      <StatusMark state={props.entry.state} />
      <View className="min-w-0 flex-1">
        <CommandText compact={!props.shown} command={props.entry.command}>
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

function CommandLine(props: CommandLineProps): React.JSX.Element {
  const { entry } = props;

  return (
    <View className="flex-row items-start gap-2">
      <View className="min-w-0 flex-1">
        <CollapsibleTrigger
          // Named as its row always was; the expanded state says whether its output shows.
          aria-label={props.label}
        >
          <CommandSummary
            shown={props.shown}
            entry={entry}
            duration={props.duration}
          />
        </CollapsibleTrigger>
      </View>
      <CommandActions entry={entry} />
    </View>
  );
}

// The name of the command's line. In a group, a row or the group's title above the box already carries the command's name.
function useLineLabel(call: FeedToolCall): string {
  const grouped = use(GroupChild);
  const title = toolCallTitle(call.row, call.awaitingApproval, grouped);

  return grouped ? `Output: ${title}` : title;
}

// One command of a transcript: its line, and, while shown, what it printed.
export function CommandEntryRow({
  call,
  initiallyShown,
  now,
}: CommandEntryRowProps): React.JSX.Element {
  const entry = commandEntry(call.row, call.awaitingApproval);
  const [shown, setShown] = useState(initiallyShown);
  const sheet = useOutputSheet();
  const duration = useToolCallDuration(call.row, now);
  const open = (): void => sheet.setOpen(true);
  const titled = use(GroupLiveId) === call.row.id;
  const outcome = toolCallFacts(call.row).permissionOutcome;
  const label = useLineLabel(call);

  // The kit's collapsible animates the output in and out, honours reduced motion, and keeps the Feed's place while it does.
  return (
    <Collapsible open={shown} onOpenChange={setShown}>
      <ShellHeader shown={shown} setShown={setShown} />
      <View
        className={cn(trayCardClassName, 'gap-1 px-3 py-2')}
        testID="command-entry"
      >
        {outcome && !titled ? (
          <PermissionOutcome outcome={outcome} role="code" />
        ) : null}
        <CommandLine
          shown={shown}
          entry={titled ? { ...entry, description: undefined } : entry}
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

// Every word of a command box is set in the Code role, so its heading, its command and what it printed share one size.
function ShellHeader({
  shown,
  setShown,
}: {
  shown: boolean;
  setShown: (value: boolean) => void;
}): React.JSX.Element {
  const label = shown ? 'Hide output' : 'Show output';

  return (
    <View className="h-8 shrink-0 flex-row items-center gap-2 px-2">
      <Icon name="terminal" tone="muted" size="sm" />
      <Text role="code">Shell</Text>
      <View className="ml-auto">
        <Pressable
          role="button"
          aria-label={label}
          onPress={() => setShown(!shown)}
        >
          <View className="h-8 justify-center px-2">
            <Text role="code" tone="muted">
              {label}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}
