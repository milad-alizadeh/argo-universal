import { SizeClass } from '@repo/kit/size-class/size-class';
import { RetainedPageVisibility, useDrawnPage } from '@repo/kit/use-shown-page';
import { useIsPreview } from 'expo-router';
import {
  createElement,
  memo,
  use,
  useDeferredValue,
  useMemo,
  useState,
} from 'react';
import type * as React from 'react';
import { View, type ViewStyle } from 'react-native';
import { FeedMediaProvider, RunCommandContext } from '#features/feed';
import {
  ConnectedReplaceableSlots,
  FeedSessionRowProvider,
  LinkMarksProvider,
  useOpenPluginPage,
} from '#features/plugins';
import { useServerScopeComponent } from '#features/servers';
import { useServerScope } from '#lib/product/server-scope';
import { newSessionId } from '../../../lib/product/navigation/new-session';
import {
  sessionsInDrawOrder,
  retainSession,
  sessionAddress,
  type RetainedSessionAddress,
} from './retained-sessions';
import {
  SessionDetailView,
  type SessionDetailViewProps,
  type SessionHeaderPage,
} from './session-detail-view';
import { SessionNewScreen } from './session-new-screen';
import { ConnectedSessionHeader } from './session-page-header';
import { type SessionPageMenu, useSessionPageMenu } from './session-page-menu';
import { useDelegatedAttention } from './use-delegated-attention';
import { MarkFeedSeen } from './use-mark-seen';
import { useRunCommand } from './use-run-command';
import {
  type OpenedSession,
  type SessionPage,
  useSessionPage,
} from './use-session-page';

export interface SessionDetailScreenProps {
  id: string;
  // New Session's Project, when it was opened from one.
  projectId?: string;
  // New Session's Composer text, when a Plugin opened it with one.
  draft?: string;
  // New Session was opened to start a Conversation at once, as the App Shortcut does.
  conversationRequested?: boolean;
  // New Session was opened to send a Start Session App Shortcut's request, by its id.
  sessionRequest?: string;
}

// One Session, or New Session for the id no Session has: the first prompt's hand-off only changes the id, so the route keeps its screen. A new id starts every piece of state over.
export function SessionDetailScreen({
  id,
  projectId,
  draft,
  conversationRequested,
  sessionRequest,
}: SessionDetailScreenProps): React.ReactNode {
  const { id: serverId } = useServerScope();

  if (id === newSessionId)
    return (
      <SessionNewScreen
        key={`${serverId}:${projectId ?? ''}`}
        projectId={projectId}
        draft={draft}
        conversationRequested={conversationRequested}
        sessionRequest={sessionRequest}
      />
    );

  return (
    <SizeClass
      wide={<RetainedSessions sessionId={id} />}
      compact={
        <ConnectedSession
          key={sessionAddress(serverId, id).key}
          sessionId={id}
        />
      }
    />
  );
}

function useRecentSessions(
  address: RetainedSessionAddress,
): RetainedSessionAddress[] {
  const [recent, setRecent] = useState([address]);
  const next = retainSession(recent, address);

  if (next !== recent) setRecent(next);

  return next;
}

/*
 * The three most recently shown wide Session pages keep their live Feeds. The page shown follows the route a render
 * behind: the click's own render keeps the pages as they are, so the list marks its row at once, and the next Session
 * mounts in a render the browser can interrupt to draw a frame.
 */
function RetainedSessions({
  sessionId,
}: {
  sessionId: string;
}): React.JSX.Element {
  const { id: serverId } = useServerScope();

  const address = useMemo(
    () => sessionAddress(serverId, sessionId),
    [serverId, sessionId],
  );

  const shown = useDeferredValue(address);
  const recent = useRecentSessions(shown);

  const drawn = useDrawnPage();

  return (
    <View {...shownOrHidden(drawn, coveredStyle)}>
      {sessionsInDrawOrder(recent).map((address) => (
        <RetainedSession
          key={address.key}
          address={address}
          visible={address.key === shown.key}
        />
      ))}
    </View>
  );
}

/*
 * A wide window keeps the page Back returns to laid out under the shown one, which is see-through. The page hides
 * itself whenever it is not the drawn page, by the same focus that decides which page holds the Frame's header, so
 * its Feed never shows through the Session in front. It keeps its place, so Back finds its Feed where it was left.
 */
const coveredStyle = { flex: 1, opacity: 0 } as const;

// A kept Session page lies over the shown one, unseen, so mounting it never moves the shown page.
const retainedStyle = {
  position: 'absolute',
  width: '100%',
  height: '100%',
  opacity: 0,
} as const;

// Shown, or kept mounted but unseen, unread and unclickable.
function shownOrHidden(
  shown: boolean,
  hiddenStyle: ViewStyle,
): React.ComponentProps<typeof View> {
  return {
    'aria-hidden': !shown,
    className: shown ? undefined : 'web:invisible',
    pointerEvents: shown ? 'auto' : 'none',
    style: shown ? { flex: 1 } : hiddenStyle,
  };
}

// Memoised, so a page redraws from its own state and not with the navigator above it.
const RetainedSession = memo(function RetainedSession({
  address,
  visible,
}: {
  address: RetainedSessionAddress;
  visible: boolean;
}): React.JSX.Element {
  const ServerScope = useServerScopeComponent();
  const page = <ConnectedSession sessionId={address.sessionId} />;

  return (
    // A page its stack has covered stays quiet whichever of its Sessions is shown.
    <RetainedPageVisibility value={use(RetainedPageVisibility) && visible}>
      <View {...shownOrHidden(visible, retainedStyle)}>
        {ServerScope
          ? createElement(ServerScope, { serverId: address.serverId }, page)
          : page}
      </View>
    </RetainedPageVisibility>
  );
});

// A Feed row a Plugin replaces runs its Operations for this Session and its Project; the Sessions its Agent started draw as the Sessions list's own rows. The cards' pages are drawn beside the page, so a preview draws the same cards.
function ConnectedSession({
  sessionId,
}: Pick<SessionPage, 'sessionId'>): React.JSX.Element {
  const preview = useIsPreview();
  const opened = useSessionPage({ sessionId, preview });
  const body = { sessionId, preview, opened };
  const openPage = useOpenPluginPage();
  const runCommand = useRunCommand(sessionId);

  return (
    <ConnectedReplaceableSlots session={opened.session}>
      <LinkMarksProvider projectId={opened.session.projectId}>
        <FeedMediaProvider sessionId={sessionId}>
          <FeedSessionRowProvider onOpenPluginPage={openPage}>
            <RunCommandContext value={runCommand}>
              <MarkFeedSeen
                sessionId={sessionId}
                revision={opened.seenRevision}
              />
              <SessionPageBody {...body} />
            </RunCommandContext>
          </FeedSessionRowProvider>
        </FeedMediaProvider>
      </LinkMarksProvider>
      {opened.cards.follows}
    </ConnectedReplaceableSlots>
  );
}

// iOS's long-press preview draws the page outside its stack: it takes no header, and a peek does not mark the Session seen.
function SessionPageBody({
  sessionId,
  preview,
  opened,
}: SessionPage & { opened: OpenedSession }): React.JSX.Element {
  const menu = useSessionPageMenu(sessionId, opened.props);

  if (preview)
    return (
      <View className="min-h-0 flex-1 overflow-hidden bg-content">
        <SessionDetailView {...previewed(menu.props)} />
      </View>
    );

  return headed(sessionId, opened.cards, menu);
}

// The page under its header, with the header menu's dialogs.
function headed(
  sessionId: string,
  cards: OpenedSession['cards'],
  { props, dialogs }: SessionPageMenu,
): React.JSX.Element {
  const drawHeader = (page: SessionHeaderPage): React.JSX.Element => (
    <ConnectedSessionHeader page={page} sessionId={sessionId} cards={cards} />
  );

  return (
    <>
      {props.state === 'open' && !props.archived ? (
        <DelegatedSessionView
          {...props}
          sessionId={sessionId}
          drawHeader={drawHeader}
        />
      ) : (
        <SessionDetailView {...props} drawHeader={drawHeader} />
      )}
      {dialogs}
    </>
  );
}

const previewed = (props: SessionDetailViewProps): SessionDetailViewProps =>
  props.state === 'open' ? { ...props, preview: true } : props;

function DelegatedSessionView({
  sessionId,
  drawHeader,
  ...props
}: Extract<SessionDetailViewProps, { state: 'open' }> & {
  sessionId: string;
  drawHeader: (page: SessionHeaderPage) => React.JSX.Element;
}): React.JSX.Element {
  const delegated = useDelegatedAttention(sessionId);

  const feed = delegated.length
    ? { ...props.feed, items: [...props.feed.items, ...delegated] }
    : props.feed;

  return <SessionDetailView {...props} feed={feed} drawHeader={drawHeader} />;
}
