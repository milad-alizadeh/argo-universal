import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { ListItemInert } from '@repo/kit/primitives/lists/list-item';
import { Pill } from '@repo/kit/primitives/status/pill';
import type * as React from 'react';
import { View } from 'react-native';
import { DiffDeltas } from '../change-diff-total';
import {
  ChangeStage,
  type ChangeStageProps,
  SecondaryChangeStageIcon,
} from '../change-stage/change-stage';
import { changeDescription } from '../change-stage/change-stage-model';
import { ShellsCount, SubagentsCount } from './session-row-meta-counts';
import type { SessionRowMetadataProps } from './session-row-metadata-props';
import type { MoreEntry } from './session-row-more';

export type { SessionRowMetadataProps } from './session-row-metadata-props';

// One part of a Session row's meta line: how the line draws it, and how "+N" lists it once it no longer fits.
export interface MetaPart {
  line: React.ReactElement;
  entry: MoreEntry;
}

// Argo's own parts press the row: only the Plugins' items take presses of their own.
const inertPart = (entry: MoreEntry, line: React.ReactNode): MetaPart => ({
  line: <ListItemInert key={entry.key}>{line}</ListItemInert>,
  entry,
});

const changeText = (change: ChangeStageProps): string =>
  change.text ??
  (change.number === undefined
    ? changeDescription(change)
    : `#${change.number}`);

function pullRequestPart({ pullRequest }: SessionRowMetadataProps): MetaPart[] {
  if (!pullRequest) return [];

  const entry = {
    key: 'pull-request',
    text: changeText(pullRequest),
    leading: <SecondaryChangeStageIcon {...pullRequest} />,
  };

  return [
    inertPart(
      entry,
      <ChangeStage {...pullRequest} testID="session-pull-request-slot" />,
    ),
  ];
}

// The Checkout's line totals stand where a Change would; a Change replaces them, and none shows for no lines, no read yet or an archived Session.
function changesPart({
  session,
  pullRequest,
}: SessionRowMetadataProps): MetaPart[] {
  const { changes } = session;

  if (pullRequest || !changes || session.archivedAt !== null) return [];

  if (changes.additions === 0 && changes.deletions === 0) return [];

  const entry = {
    key: 'changes',
    text: `+${changes.additions} −${changes.deletions}`,
  };

  return [
    inertPart(
      entry,
      <View
        className="flex-row items-center gap-1"
        testID="session-changes-slot"
      >
        <DiffDeltas {...changes} />
      </View>,
    ),
  ];
}

// One kind of running work: its key, glyph and name, and how many run now.
interface RunningWork {
  key: 'shells' | 'subagents';
  icon: 'agent' | 'terminal';
  running: number;
}

function runningPart(work: RunningWork, line: React.ReactNode): MetaPart[] {
  if (work.running === 0) return [];

  const entry = {
    key: work.key,
    text: `${work.running} running`,
    leading: <Icon name={work.icon} />,
  };

  return [inertPart(entry, line)];
}

const shellsWork = {
  key: 'shells',
  icon: 'terminal',
} as const;

const agentsWork = {
  key: 'subagents',
  icon: 'agent',
} as const;

function archivedPart({ session }: SessionRowMetadataProps): MetaPart[] {
  if (session.archivedAt === null) return [];

  return [
    inertPart(
      { key: 'archived', text: 'Archived' },
      <Pill text="Archived" tone="muted" />,
    ),
  ];
}

// The active Background Task and Agent counts, each with its running dot.
function runningParts(props: SessionRowMetadataProps): MetaPart[] {
  const { shells, subagents } = props.session;
  const shellsLine = <ShellsCount {...props} />;
  const agentsLine = <SubagentsCount {...props} />;

  return [
    ...runningPart({ ...shellsWork, running: shells.running }, shellsLine),
    ...runningPart({ ...agentsWork, running: subagents.running }, agentsLine),
  ];
}

function serverPart({ session }: SessionRowMetadataProps): MetaPart[] {
  const text = session.remoteServerName;

  if (!text) return [];

  const leading = <Icon name="computer" />;

  return [
    inertPart(
      { key: 'server-device', text, leading },
      <View className="flex-row items-center gap-1">
        {leading}
        <Text tone="muted">{text}</Text>
      </View>,
    ),
  ];
}

// The Change, or else the Checkout's totals, leads the active Background Task and Agent counts; the Plugins' items follow them on the line.
export function argoMetaParts(props: SessionRowMetadataProps): MetaPart[] {
  return [
    ...serverPart(props),
    ...pullRequestPart(props),
    ...changesPart(props),
    ...runningParts(props),
    ...archivedPart(props),
  ];
}
