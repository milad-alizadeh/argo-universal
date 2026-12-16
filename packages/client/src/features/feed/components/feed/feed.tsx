import type {
  ConversationPartial,
  LiveHeader as LiveHeaderValue,
  ToolCallUpdate,
} from '@repo/contracts';
import { Text } from '@repo/kit/primitives/content/text';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import type * as React from 'react';
import { memo, useMemo } from 'react';
import { ComposerCover } from '#lib/product/composer-cover';
import { NewSessionQuestion } from '#lib/product/new-session-question';
import { useFeedTrayInset } from '#lib/product/session-column';
import type { ImageUrl } from '../../hooks/use-blob-uri';
import { FeedOutputModeProvider } from '../../stores/feed-output-mode';
import type { FeedViewItem } from '../../view/feed-view';
import { usePartialTranscripts } from '../../view/use-partial-transcripts';
import { drawnFeedItems } from '../drawn-feed-item';
import { FeedImages } from '../feed-images';
import type { LimitReachedNoticeProps } from '../limit-reached/limit-reached-notice';
import { withoutDisclosedTurnEnds } from '../turn-end/turn-end';
import { newestKeyOf, withLiveHeader } from './feed-entry';
import { FeedList, type FeedListProps } from './feed-list';
import { FeedTrayInset } from './feed-row';
import { useExitingLiveHeader } from './use-exiting-live-header';
import { useReportsAtEnd } from './use-feed-scroll-position';

export interface FeedProps {
  sessionId?: string;
  items: readonly FeedViewItem[];
  partials?: readonly ConversationPartial[];
  // The Turn's live line, drawn last while a Turn runs and no open group already draws the work.
  liveHeader: LiveHeaderValue | null;
  // The Feed row a `tool_call` live header names, for its icon.
  liveToolCall?: ToolCallUpdate;
  loadingOlder: boolean;
  hasOlder?: boolean;
  // Asks for older rows when the reader nears the top.
  onStartReached: () => void;
  imageUrl: ImageUrl;
  // The checkout's branch, under the empty Feed's heading.
  checkoutBranch?: string;
  // Fixes the live header's clock, for stories and tests.
  now?: number;
  // Opens a Subagent row's Feed, where the Session offers one.
  onOpenSubagent?: (subagentSessionId: string) => void;
  // Whether the reader can see the Feed's end; an empty Feed always shows it.
  onAtEndChange?: (atEnd: boolean) => void;
  // A Feed read without a Composer, such as a Subagent's: it opens on the first row, pins no prompt and does not follow the end, and nothing at its end clears a Composer.
  opensAtStart?: boolean;
  // The Session row's preview opens at the latest message and leaves the Session's reading position alone.
  preview?: boolean;
  // Drawn after the last row while the Session's Agent is out of credit.
  limitReached?: LimitReachedNoticeProps;
}

// An empty Feed's end is always on screen, even when its rows are hidden.
function EmptyFeedAtEnd({
  children,
  onAtEndChange,
}: {
  children: React.ReactNode;
  onAtEndChange?: FeedProps['onAtEndChange'];
}): React.ReactNode {
  useReportsAtEnd(true, onAtEndChange);

  return children;
}

function useDrawnItems(items: FeedProps['items']): FeedViewItem[] {
  return useMemo(
    () => drawnFeedItems(withoutDisclosedTurnEnds(items)),
    [items],
  );
}

function useFeedEntries(
  props: FeedProps,
): Pick<FeedListProps, 'entries' | 'newestKey' | 'turnRunning'> {
  const { liveHeader, liveToolCall, sessionId } = props;
  const drawnItems = useDrawnItems(props.items);

  const entries = useMemo(
    () => withLiveHeader(drawnItems, liveHeader, liveToolCall),
    [drawnItems, liveHeader, liveToolCall],
  );

  const turnRunning = liveHeader !== null;
  const visible = useExitingLiveHeader(entries, sessionId, turnRunning);

  return {
    entries: visible,
    newestKey: newestKeyOf(drawnItems),
    turnRunning,
  };
}

// What a Feed read without a Composer leaves for one at its end.
const noComposerCover = 0;

// A read-only Feed, such as an Agent's, has no Composer and never asks what to work on (#3212).
const emptyAgentFeedTitle = 'Nothing reported';

const emptyAgentFeedDescription = 'This Agent reported none of its work.';

function EmptyAgentFeed(): React.JSX.Element {
  return (
    <EmptyState
      title={emptyAgentFeedTitle}
      description={emptyAgentFeedDescription}
    />
  );
}

function emptyFeedContent(props: Omit<FeedProps, 'partials'>): React.ReactNode {
  if (props.items.length || props.hasOlder) return null;

  if (props.opensAtStart) return <EmptyAgentFeed />;

  return (
    <NewSessionQuestion>
      {!!props.checkoutBranch && (
        <Text role="secondary">{props.checkoutBranch}</Text>
      )}
    </NewSessionQuestion>
  );
}

// A Session's rows, oldest first, from the top of the view: it opens at the newest, brings a new Prompt to the top and lets its answer stream in below without scrolling, and keeps the reader's place when older rows page in above.
export function Feed({
  partials,
  items,
  ...props
}: FeedProps): React.JSX.Element {
  const drawn = usePartialTranscripts(items, props.sessionId, partials);

  return (
    <FeedOutputModeProvider>
      <DrawFeed {...props} items={drawn} />
    </FeedOutputModeProvider>
  );
}

const DrawFeed = memo(function DrawFeed(
  props: Omit<FeedProps, 'partials'>,
): React.JSX.Element {
  const feed = useFeedEntries(props);

  if (!feed.entries.length)
    return (
      <EmptyFeedAtEnd onAtEndChange={props.onAtEndChange}>
        {emptyFeedContent(props)}
      </EmptyFeedAtEnd>
    );

  return (
    <FeedWithImages
      {...props}
      {...feed}
      sessionId={props.preview ? undefined : props.sessionId}
      opensAtStart={!props.preview && props.opensAtStart}
      alignItemsAtEnd={props.preview}
    />
  );
});

// The Feed's images open above its list, so one stays open when its row scrolls out and is no longer drawn.
function FeedWithImages(props: FeedListProps & FeedProps): React.JSX.Element {
  return (
    <FeedImages items={props.items} imageUrl={props.imageUrl}>
      <FeedWithCover {...props} />
    </FeedImages>
  );
}

// A Feed that opens at its start has no Composer at its end, so it keeps no room for one.
function FeedWithCover(props: FeedListProps): React.JSX.Element {
  const inset = useFeedTrayInset(props.opensAtStart);

  if (!props.opensAtStart)
    return (
      <FeedTrayInset.Provider value={inset}>
        <FeedList {...props} />
      </FeedTrayInset.Provider>
    );

  return (
    <ComposerCover.Provider value={noComposerCover}>
      <FeedList {...props} />
    </ComposerCover.Provider>
  );
}
