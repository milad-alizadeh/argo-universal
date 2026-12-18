import { Mark } from '@repo/kit/primitives/content/code';
import { Text, type Tone } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';
import type { CommandEntry, CommandState } from '../../view/command-transcript';
import { spacedDuration } from '../../view/duration-text';
import { FeedOrb } from '../feed-orb';

// How one command stands: its mark beside the command, and its words under it.

const settledIcons = {
  succeeded: { name: 'check', tone: 'success' },
  failed: { name: 'close', tone: 'danger' },
  stopped: { name: 'subtract', tone: 'muted' },
} as const;

// One line-height box, so the mark sits on the command's first line however far it wraps.
export function StatusMark({
  state,
}: {
  state: CommandState;
}): React.JSX.Element {
  return (
    <View className="h-5 w-4 shrink-0 items-center justify-center">
      <StatusGlyph state={state} />
    </View>
  );
}

function StatusGlyph({ state }: { state: CommandState }): React.JSX.Element {
  if (state === 'awaiting_approval')
    return <View className="size-2 rounded-full bg-warning" />;

  if (state === 'running' || state === 'waiting')
    return <FeedOrb size="sm" state="shaping" continues />;

  const icon = settledIcons[state];

  // As small on a phone as on a desktop, so the mark sits under the command rather than beside it.
  return <Mark name={icon.name} tone={icon.tone} />;
}

const stateWords: Partial<Record<CommandState, string>> = {
  waiting: 'Waiting for output',
  stopped: 'Stopped',
};

const metaTones: Partial<Record<CommandState, Tone>> = {
  failed: 'danger',
};

function metaText(entry: CommandEntry, duration?: string): string | undefined {
  const exit =
    entry.state === 'failed' && entry.exitCode != null
      ? `exit ${entry.exitCode}`
      : undefined;

  const words = stateWords[entry.state] ?? exit;

  const time = duration && spacedDuration(duration);

  return [words, time].filter(Boolean).join(' · ') || undefined;
}

// Under the command: what the Agent said it does, then how it stands, so the command keeps the whole width.
export function EntryDetail({
  entry,
  duration,
}: {
  entry: CommandEntry;
  duration?: string;
}): React.JSX.Element | null {
  // A command awaiting approval says so, and for how long, in its own band.
  const meta =
    entry.state === 'awaiting_approval' ? undefined : metaText(entry, duration);

  if (!meta && !entry.description) return null;

  return (
    <Text role="code" tone="muted">
      {entry.description ? `${entry.description}${meta ? ' · ' : ''}` : null}
      {meta ? (
        <Text role="code" tone={metaTones[entry.state] ?? 'muted'}>
          {meta}
        </Text>
      ) : null}
    </Text>
  );
}

// A command held for the person's answer: a band of its own, roomy enough to read at a glance and to wrap when narrow.
export function ApprovalBand({
  duration,
}: {
  duration?: string;
}): React.JSX.Element {
  return (
    <View
      role="status"
      testID="command-approval"
      className="ml-6 flex-row flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-warning/30 bg-warning/10 px-3 py-2"
    >
      <View className="size-2 rounded-full bg-warning" />
      <Text role="code" tone="warning">
        Awaiting approval
      </Text>
      {duration ? (
        <Text role="code" tone="muted">
          {`Waiting ${duration}`}
        </Text>
      ) : null}
    </View>
  );
}
