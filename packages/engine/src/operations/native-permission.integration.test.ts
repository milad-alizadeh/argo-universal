import { expect, it } from 'vitest';
import { waitForAcpSnapshot } from '#mocks/acp-feed';
import {
  answerPermission,
  askAccessChange,
  permissionJourney,
  changeAgentAccess,
  permissionRow,
} from '#mocks/native-permission';
import { probeAutoAllow } from '#mocks/native-permission-probe';
import { runOperation } from '#mocks/operations';

it('asks despite bypass mode and an auto-allow Plugin, then changes Agent access through the same Operation Tool call', async () => {
  const journey = await permissionJourney();
  const { request, outcome } = await askAccessChange(journey);
  expect(request).toMatchObject({
    title: 'Change Agent access',
    operation: { id: changeAgentAccess.id },
  });
  const row = await permissionRow(journey, request);
  expect(row).toMatchObject({
    status: 'in_progress',
    toolCallId: request.toolCallId,
  });
  const probe = await probeAutoAllow(journey, request);

  await answerPermission(journey, request, 'allow_once');
  await probe.completion;
  expect(probe.answers).toEqual([
    { outcome: { outcome: 'selected', optionId: 'allow_once' } },
  ]);
  expect(await outcome).toEqual([
    { status: 'fulfilled', value: { enabled: false } },
  ]);
  expect(await permissionRow(journey, request)).toMatchObject({
    id: row.id,
    status: 'completed',
    _meta: {
      argo: {
        permissionOutcome: { outcome: 'selected', optionId: 'allow_once' },
      },
    },
  });
  expect(await journey.host.caller.agent.getAccess()).toEqual({
    enabled: false,
  });
}, 30_000);

it("asks before an ask Operation although the Session's Claude launch settings allow Argo's operation tools", async () => {
  const journey = await permissionJourney();
  const [opening] = journey.openings;
  expect(opening?._meta).toMatchObject({
    claudeCode: {
      options: {
        allowedTools: expect.arrayContaining([
          expect.stringMatching(/^mcp__argo-[0-9a-f]+__operation_run$/),
        ]),
      },
    },
  });
  const { request } = await askAccessChange(journey);
  expect(request).toMatchObject({ operation: { id: changeAgentAccess.id } });
  await answerPermission(journey, request, 'reject_once');
  expect(await journey.host.caller.agent.getAccess()).toEqual({
    enabled: true,
  });
}, 30_000);

it('denies with the exact refusal and records it without changing Agent access', async () => {
  const journey = await permissionJourney();
  const { request, outcome } = await askAccessChange(journey);
  await answerPermission(journey, request, 'reject_once');
  expect(await outcome).toMatchObject([
    { status: 'rejected', reason: { message: 'The user refused' } },
  ]);
  expect(await permissionRow(journey, request)).toMatchObject({
    status: 'failed',
    rawOutput: { error: 'The user refused' },
    _meta: {
      argo: {
        permissionOutcome: { outcome: 'selected', optionId: 'reject_once' },
      },
    },
  });
  expect(await journey.host.caller.agent.getAccess()).toEqual({
    enabled: true,
  });
}, 30_000);

it('refuses confirmation without an active Turn instead of leaving a waiting call', async () => {
  const journey = await permissionJourney();
  await expect(
    runOperation(journey.session.caller.operations, {
      ...changeAgentAccess,
    }),
  ).rejects.toMatchObject({
    message: 'A Permission request requires an active Turn',
    data: { code: 'CONFLICT' },
  });

  const snapshot = await waitForAcpSnapshot(
    journey.host,
    journey.session.sessionId,
    () => true,
  );

  expect(snapshot.pendingPermission).toBeNull();
}, 30_000);
