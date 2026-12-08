import type {
  NewSessionRequest,
  TerminalOutputResponse,
} from '@agentclientprotocol/sdk/unstable';
import type { PendingPermission, ToolCallUpdate } from '@repo/contracts';
import { assert, expect } from 'vitest';
import type { OperationWaitClock } from '../src/operations';
import { emptySessionInput, startAcpEngine } from './acp-engine';
import { waitForAcpSessionIdle, waitForAcpSnapshot } from './acp-feed';
import { hookRecords } from './hook-plugins';
import {
  autoAllowPlugin,
  permissionScenario,
} from './native-permission-scenario';
import { askOperation, type AskedOperation } from './operation-permissions';
import { beginHeldTurn } from './operation-race';
import { openAccessSession } from './session-access';

export async function permissionJourney(
  operationWaitClock?: OperationWaitClock,
): Promise<PermissionJourney> {
  const outputs: TerminalOutputResponse[] = [];
  const openings: NewSessionRequest[] = [];
  const release = Promise.withResolvers<void>();

  const host = await startAcpEngine(
    permissionScenario(outputs, release, { operationWaitClock, openings }),
  );

  expect(
    await host.caller.plugin.activate({ pluginId: autoAllowPlugin }),
  ).toMatchObject({ state: 'running', error: null });

  const session = await openAccessSession({ host, outputs }, 'Caller');

  const target = await openTarget(host);

  return { host, session, target, release, outputs, openings };
}

const openTarget = async (host: Host): Promise<{ sessionId: string }> => {
  const target = await host.caller.session.new({
    ...emptySessionInput,
    checkout: { type: 'worktree', baseBranch: 'main' },
    prompt: [{ type: 'text', text: 'Target' }],
  });

  await waitForAcpSessionIdle(host, target.sessionId);

  return target;
};

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

export type PermissionJourney = {
  host: Host;
  session: Awaited<ReturnType<typeof openAccessSession>>;
  target: { sessionId: string };
  release: PromiseWithResolvers<void>;
  outputs: TerminalOutputResponse[];
  // Every `session/new` the Agent received, the calling Session's first.
  openings: NewSessionRequest[];
};

export const changeAgentAccess = {
  id: 'agent.setAccess',
  params: { enabled: false },
} as const;

export async function askAccessChange(
  journey: PermissionJourney,
): Promise<AskedOperation> {
  const { host, session } = journey;

  await beginHeldTurn(host, session.sessionId);

  const asked = await askOperation(journey, changeAgentAccess);

  const { configOptions } = await waitForAcpSnapshot(
    host,
    session.sessionId,
    (value) => value.pendingPermission?.requestId === asked.request.requestId,
  );

  expect(configOptions).toContainEqual(
    expect.objectContaining({ configId: 'mode', currentValue: 'bypass' }),
  );
  expect(await hookRecords(host.home, autoAllowPlugin)).toEqual([]);

  return asked;
}

export async function permissionRow(
  journey: PermissionJourney,
  request: PendingPermission,
): Promise<ToolCallUpdate> {
  const row = await journey.host.caller.feed.row({
    sessionId: journey.session.sessionId,
    id: `argo:${request.toolCallId}`,
  });

  assert(row?.sessionUpdate === 'tool_call_update');

  return row;
}

export function answerPermission(
  journey: PermissionJourney,
  request: PendingPermission,
  optionId: string,
): Promise<object> {
  return journey.host.caller.session.answerPermission({
    sessionId: journey.session.sessionId,
    requestId: request.requestId,
    optionId,
  });
}
