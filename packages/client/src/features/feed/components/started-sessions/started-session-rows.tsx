import { Surface } from '@repo/kit/primitives/layout/surface';
import { SessionRow } from '@repo/kit/primitives/lists/session-row';
import { SessionRowDrawingContext } from '@repo/kit/session-row-drawing';
import type * as React from 'react';
import { createElement, Fragment, memo, useContext } from 'react';
import { View } from 'react-native';
import {
  useServerScopeComponent,
  useOtherServersByLinkId,
} from '#features/servers';
import type { FeedStartedSessions, StartedSession } from '../../view/feed-view';
import { ToolCallRow } from '../tool-call-row/tool-call-row';

export interface StartedSessionRowsProps {
  item: FeedStartedSessions;
}

// Each Session's row, split from the next by a hairline.
function SessionRows({ sessions }: FeedStartedSessions): React.JSX.Element {
  return (
    <>
      {sessions.map((started, index) => (
        <Fragment key={started.row.id}>
          {index > 0 && <View className="h-px bg-hairline" />}
          <View className="web:rounded-none">
            {started.serverId ? (
              <RemoteSessionRow {...started} serverId={started.serverId} />
            ) : (
              <SessionRow sessionId={started.sessionId} />
            )}
          </View>
        </Fragment>
      ))}
    </>
  );
}

function RemoteSessionRow({
  sessionId,
  serverId,
  row,
}: StartedSession & { serverId: string }): React.JSX.Element {
  const scope = useOtherServersByLinkId().resolved.get(serverId);
  const ServerScope = useServerScopeComponent();

  if (!scope || !ServerScope) return <ToolCallRow row={row} />;

  return createElement(
    ServerScope,
    { serverId: scope },
    <SessionRow sessionId={sessionId} />,
  );
}

// Where the App draws no Session rows, such as a Subagent's Feed, the calls that started them draw as they always did.
function StartCalls({ sessions }: FeedStartedSessions): React.JSX.Element {
  return (
    <View className="gap-2 wide-type:gap-1.5">
      {sessions.map(({ row }) => (
        <ToolCallRow key={row.id} row={row} />
      ))}
    </View>
  );
}

/*
 * The Sessions this Session's Agent started together, on one plate: each is the Sessions list's own row for it, read
 * live, so it shows the Session's title, status, checklist progress, changes and pull request as they change. Pressing a
 * row opens that Session.
 */
export const StartedSessionRows = memo(function StartedSessionRows({
  item,
}: StartedSessionRowsProps) {
  const drawsRows = useContext(SessionRowDrawingContext) !== null;

  if (!drawsRows) return <StartCalls {...item} />;

  return (
    <View className="overflow-hidden rounded-2xl wide:max-w-content-wide">
      <Surface kind="card">
        <SessionRows {...item} />
      </Surface>
    </View>
  );
});
