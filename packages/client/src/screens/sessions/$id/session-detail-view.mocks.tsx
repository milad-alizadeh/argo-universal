import type { SessionSnapshot, SessionUpdate } from '@repo/contracts';
import {
  type FeedMock,
  recordedFeedMocks,
  recordedSessionOptions,
} from '@repo/mocks/app';
import { fn } from 'storybook/test';
import { findLiveToolCall, toFeedView } from '#features/feed';
import {
  installedAgentOf,
  recordedFeedMock,
  recordedImageUrl,
} from '../../../lib/product/feed-message.mocks';
import type { OpenSessionViewProps } from './session-detail-view';

const editAndCommand = recordedFeedMock('agent-1', 'edit-and-command');

const recordedHeader = editAndCommand.liveHeaders.findLast(
  (header) => header.startedAt !== null && header.source.type === 'tool_call',
);

if (!recordedHeader) throw new Error('No running live header recorded');

export const runningHeader = recordedHeader;

// A clock four minutes and twelve seconds into the running Turn.
const runningTurnNow = (runningHeader.startedAt ?? 0) + 252_000;

function liveStartedAt({ liveHeader }: SessionSnapshot): number | null {
  return liveHeader?.startedAt ?? null;
}

function recordedHeaderProps(
  snapshot: SessionSnapshot,
): OpenSessionViewProps['header'] {
  const status = snapshot.state === 'idle' ? 'idle' : 'running';

  return {
    title: snapshot.title,
    status,
    startedAt: liveStartedAt(snapshot),
    now: runningTurnNow,
    menu: { archived: false, status, onRename: fn(), onArchive: fn() },
  };
}

function recordedFeedProps(
  mock: FeedMock,
  snapshot: SessionSnapshot,
): OpenSessionViewProps['feed'] {
  return {
    items: toFeedView(mock.rows, snapshot).items,
    liveHeader: snapshot.liveHeader,
    liveToolCall: findLiveToolCall(mock.rows, snapshot),
    loadingOlder: false,
    onStartReached: fn(),
    imageUrl: recordedImageUrl,
    checkoutBranch: snapshot.checkout.branch ?? undefined,
    now: runningTurnNow,
  };
}

function recordedCheckout({
  checkout,
}: SessionSnapshot): RecordedConfiguration['checkout'] {
  return {
    branch: checkout.branch ?? '',
    newWorktree: checkout.type !== 'main',
    path: checkout.path,
  };
}

type RecordedConfiguration = NonNullable<
  OpenSessionViewProps['composer']['configuration']
>;

function recordedConfiguration(
  mock: FeedMock,
  snapshot: SessionSnapshot,
): RecordedConfiguration {
  const agent = installedAgentOf(mock.agent);

  return {
    agent,
    configOptions: recordedSessionOptions(agent.id),
    onConfigChange: fn(),
    turnRunning: snapshot.state !== 'idle',
    checkout: recordedCheckout(snapshot),
  };
}

function recordedComposerProps(
  mock: FeedMock,
  snapshot: SessionSnapshot,
): OpenSessionViewProps['composer'] {
  return {
    draft: { text: '', attachments: [] },
    onDraftChange: fn(),
    onAttachImages: fn(),
    onAttachFiles: fn(),
    onSend: fn(),
    onStop: fn(),
    configuration: recordedConfiguration(mock, snapshot),
  };
}

// An open Session's props from a recording, through the real Feed converter.
function openSessionProps(
  mock: FeedMock,
  snapshotChanges: Partial<SessionSnapshot> = {},
): OpenSessionViewProps {
  const snapshot = { ...mock.snapshot, ...snapshotChanges };

  return {
    header: recordedHeaderProps(snapshot),
    feed: recordedFeedProps(mock, snapshot),
    composer: recordedComposerProps(mock, snapshot),
    onDropFiles: fn(),
  };
}

export const runningSession = openSessionProps(editAndCommand, {
  state: 'running',
  liveHeader: runningHeader,
  activeTurnId: 'turn-running',
});

export const idleSession = openSessionProps(
  recordedFeedMock('agent-2', 'markdown-answer'),
);

export const emptySession = openSessionProps(
  { ...editAndCommand, rows: [] },
  { title: 'New Session' },
);

// Every recording in turn, so the Feed scrolls.
export const longFeedMock: FeedMock = {
  ...editAndCommand,
  rows: copyRecordings(recordedFeedMocks),
};

export const longSession = openSessionProps(longFeedMock);

// Several screens in either direction for fast fling and reversal checks.
export const fastFlingSession = openSessionProps({
  ...editAndCommand,
  rows: copyRecordings(
    Array.from({ length: 7 }, () => recordedFeedMocks).flat(),
  ),
});

function copyRecordings(recordings: typeof recordedFeedMocks): SessionUpdate[] {
  return recordings.flatMap((mock, copy) =>
    mock.rows.map((row) => copiedRow(row, copy)),
  );
}

// One recording's row as its `copy`th copy, with ids and positions after the copies before it.
function copiedRow(row: SessionUpdate, copy: number): SessionUpdate {
  const copied = {
    ...row,
    id: `${copy}-${row.id}`,
    position: copy * 1000 + row.position,
  };

  if ('toolCallId' in copied)
    copied.toolCallId = `${copy}-${copied.toolCallId}`;

  return copied;
}
