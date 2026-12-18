import {
  sessionRequestParam,
  startConversationParam,
} from '@repo/contracts/session-route';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import type * as React from 'react';
import { createElement, useEffect, useEffectEvent } from 'react';
import {
  showsServer,
  useAppServers,
  useServerScopeComponent,
} from '#features/servers';
import { Screen } from '#lib/product/screen/screen';
import { newSessionId } from '../../../lib/product/navigation/new-session';
import { SessionDetailScreen } from './session-detail-screen';

export function SessionRoute(): React.JSX.Element | null {
  const {
    id,
    projectId,
    draft,
    server,
    conversation,
    [sessionRequestParam]: sessionRequest,
  } = useLocalSearchParams<{
    id: string;
    projectId?: string;
    draft?: string;
    server?: string;
    conversation?: string;
    [sessionRequestParam]?: string;
  }>();

  const { look, lookingAt, servers } = useAppServers();
  const ServerScope = useServerScopeComponent();
  const focused = useIsFocused();
  const available = server === undefined || showsServer(servers, server);

  // Follow the route's Server when this page opens or its Server param changes, not when navigation moves lookingAt elsewhere.
  const syncServer = useEffectEvent(() => {
    if (server === undefined && id !== newSessionId) {
      // Give older URLs a Server before Back can revisit them from another one.
      router.setParams({ server: lookingAt });
    } else if (server !== undefined && server !== lookingAt && available) {
      look(server);
    }
  });

  useEffect(() => {
    if (focused) syncServer();
  }, [focused, id, server, available]);

  if (!available)
    return (
      <Screen edges={['bottom']}>
        <EmptyState title="This Session's Server is unavailable" />
      </Screen>
    );

  const detail = (
    <SessionDetailScreen
      id={id}
      projectId={projectId}
      draft={draft}
      conversationRequested={conversation === startConversationParam.value}
      sessionRequest={sessionRequest}
    />
  );

  return ServerScope
    ? createElement(ServerScope, { serverId: server ?? lookingAt }, detail)
    : detail;
}
