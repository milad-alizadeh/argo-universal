import { useMemo } from 'react';
import type { ComposerProps } from '#features/composer';
import type { FeedProps, useSessionFeed } from '#features/feed';
import { useScreenShare } from '#features/screen-sight';
import {
  openFailureText,
  sessionMissing,
  type ShellPanelProps,
  type SessionPanels,
} from '#features/sessions';
import type { SessionCallouts } from '#features/sessions';
import { leaveForSessions } from '#lib/product/navigation/navigation';
import {
  type OpenSession,
  sessionComposerProps,
} from './session-composer-props';
import type {
  OpenSessionViewProps,
  SessionDetailViewProps,
} from './session-detail-view';
import { feedItems } from './session-feed-items';
import { sessionHeaderProps } from './session-header-props-source';
import { type StoppedTurn, stoppedTurn } from './stopped-turn';

type SessionFeed = ReturnType<typeof useSessionFeed>;

type OpenFeed = Pick<OpenSession, 'snapshot' | 'view'>;

export type SessionDetailViewSources = Omit<
  OpenSession,
  'snapshot' | 'view'
> & {
  callouts: SessionCallouts;
  shells: ShellPanelProps;
  inspectorPanels: SessionPanels;
  // The Connection dropped the Feed's open: the page keeps opening, and a toast says why.
  feedDropped: boolean;
  onStartReached: () => void;
};

type OpenSessionSources = OpenSession &
  Pick<
    SessionDetailViewSources,
    'callouts' | 'shells' | 'inspectorPanels' | 'onStartReached'
  >;

type FeedFailure = Pick<SessionDetailViewSources, 'feed' | 'feedDropped'>;

// A failed first page refetches by itself when the Connection reopens or the window regains focus. An open Session keeps its Feed and Composer when its Agent fails: the callout says why.
function failedSession(
  failure: FeedFailure,
  opened: OpenFeed | undefined,
): SessionDetailViewProps | undefined {
  if (failure.feed.error) return failedRead(failure.feed.error);

  return opened ? undefined : unopened(failure);
}

// The Server named no Session by the id, or never answered the read.
const failedRead = (
  error: NonNullable<SessionFeed['error']>,
): SessionDetailViewProps =>
  sessionMissing(error)
    ? { state: 'missing', onLeave: leaveForSessions }
    : { state: 'failed' };

// An open the Agent refused fails the page with its reason; one the Connection dropped keeps opening, and a toast says why.
function unopened({
  feed,
  feedDropped,
}: FeedFailure): SessionDetailViewProps | undefined {
  const reason = feedDropped ? undefined : openFailureText(feed.openError);

  return reason === undefined ? undefined : { state: 'failed', reason };
}

const loadedFeed = ({ snapshot, view }: SessionFeed): OpenFeed | undefined =>
  snapshot && view ? { snapshot, view } : undefined;

const openFeed = (feed: SessionFeed): OpenFeed | undefined =>
  feed.ready ? loadedFeed(feed) : undefined;

const pagingProps = (
  feed: SessionFeed,
): Pick<FeedProps, 'loadingOlder' | 'hasOlder'> => ({
  loadingOlder: feed.loadingOlder,
  hasOlder: feed.hasOlder,
});

const sessionFeedProps = (
  open: OpenSessionSources,
  stoppedEnding: StoppedTurn['ending'] | undefined,
): FeedProps => ({
  sessionId: open.sessionId,
  items: feedItems(open, stoppedEnding),
  partials: open.partials,
  liveHeader: open.snapshot.liveHeader,
  liveToolCall: open.feed.liveToolCall,
  ...pagingProps(open.feed),
  onStartReached: open.onStartReached,
  imageUrl: open.imageUrl,
  checkoutBranch: open.snapshot.checkout.branch ?? undefined,
  onAtEndChange: open.onAtEndChange,
});

const canPromptIdleSession = (open: OpenSessionSources): boolean =>
  [
    open.connected,
    open.snapshot.state === 'idle',
    open.snapshot.archivedAt === null,
    // Sign-in and launch trouble goes first: until it clears, a retried Turn could not run.
    !open.callouts.callout,
  ].every(Boolean);

const retryableTurn = (open: OpenSessionSources): StoppedTurn | undefined =>
  canPromptIdleSession(open)
    ? stoppedTurn(open.view.items, open.snapshot.promptQueue)
    : undefined;

const stoppedTurnProps = (
  open: OpenSession,
  { ending, prompt }: StoppedTurn,
): OpenSessionViewProps['stoppedTurn'] => ({
  reason: ending.end.error?.message,
  onRetry: () => open.commands.retryPrompt(prompt),
});

// The card above the Composer says how the Turn ended, so the Feed leaves its own line out.
function feedAndStoppedTurn(
  open: OpenSessionSources,
): Pick<OpenSessionViewProps, 'feed' | 'stoppedTurn'> {
  const stopped = retryableTurn(open);

  return {
    feed: sessionFeedProps(open, stopped?.ending),
    stoppedTurn: stopped && stoppedTurnProps(open, stopped),
  };
}

interface OpenParts {
  screenShare: ComposerProps['screenShare'];
  header: OpenSessionViewProps['header'];
  subagents: NonNullable<OpenSessionViewProps['subagents']>;
  createPullRequest: OpenSessionViewProps['createPullRequest'];
}

type OpenSnapshot = OpenSession['snapshot'];

// Keyed on the fields the header draws, not the snapshot, which is new with any change of the Session.
function useHeaderPart(
  sessionId: string | undefined,
  snapshot: OpenSnapshot | undefined,
): OpenParts['header'] | undefined {
  const title = snapshot?.title;
  const state = snapshot?.state;
  const startedAt = snapshot?.liveHeader?.startedAt;
  const archivedAt = snapshot?.archivedAt;

  return useMemo(
    () =>
      sessionId !== undefined &&
      title !== undefined &&
      state !== undefined &&
      archivedAt !== undefined
        ? sessionHeaderProps({
            sessionId,
            title,
            state,
            startedAt: startedAt ?? null,
            archived: archivedAt !== null,
          })
        : undefined,
    [sessionId, title, state, startedAt, archivedAt],
  );
}

function useSubagentsPart(
  snapshot: OpenSnapshot | undefined,
): OpenParts['subagents'] | undefined {
  const subagents = snapshot?.subagents;
  const workflows = snapshot?.workflows;

  return useMemo(
    () => subagents && workflows && { subagents, workflows },
    [subagents, workflows],
  );
}

function usePullRequestPart(
  open: OpenSessionSources | undefined,
): OpenParts['createPullRequest'] {
  const action = open?.commands.createPullRequest;
  const archived = open?.snapshot.archivedAt !== null;
  const canPrompt = open ? canPromptIdleSession(open) : false;

  return useMemo(
    () =>
      archived || !action
        ? undefined
        : { ...action, disabled: action.disabled || !canPrompt },
    [archived, action, canPrompt],
  );
}

// The Composer's Screen share choice, absent where this Device cannot share its screen.
function useScreenSharePart(
  sessionId: string | undefined,
): ComposerProps['screenShare'] {
  const { offered, sharing, start, stop } = useScreenShare(sessionId ?? '');

  return offered && sessionId
    ? { sharing, onStart: start, onStop: stop }
    : undefined;
}

/*
 * What the header, the Workbench and the Inspector draw from an open Session, each the same object until what it is made
 * of changes. The page is built again with each chunk of a streaming reply; these parts are none of the chunk, so what
 * draws them is not drawn again.
 */
function useOpenParts(
  open: OpenSessionSources | undefined,
): OpenParts | undefined {
  const header = useHeaderPart(open?.sessionId, open?.snapshot);
  const subagents = useSubagentsPart(open?.snapshot);
  const createPullRequest = usePullRequestPart(open);
  const screenShare = useScreenSharePart(open?.sessionId);

  return (
    header && subagents && { header, subagents, createPullRequest, screenShare }
  );
}

const openSessionProps = (
  open: OpenSessionSources,
  parts: OpenParts,
): OpenSessionViewProps => ({
  ...open.callouts,
  ...feedAndStoppedTurn(open),
  elicitation: open.elicitation,
  header: parts.header,
  composer: { ...sessionComposerProps(open), screenShare: parts.screenShare },
  createPullRequest: parts.createPullRequest,
  subagents: parts.subagents,
  shells: open.shells,
  inspectorPanels: open.inspectorPanels,
  onDropFiles: (dropped) => void open.commands.attachDroppedFiles(dropped),
  archived: open.snapshot.archivedAt !== null,
});

// What the Session view draws for the Feed's progress: failed, still opening, or open.
export function useSessionDetailProps(
  sources: SessionDetailViewSources,
): SessionDetailViewProps {
  const opened = openFeed(sources.feed);
  const open = opened && { ...sources, ...opened };
  const parts = useOpenParts(open);

  return (
    failedSession(sources, opened) ??
    (open && parts
      ? { state: 'open', ...openSessionProps(open, parts) }
      : { state: 'opening' })
  );
}
