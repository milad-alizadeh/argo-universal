import { SessionListCompactOutput, SessionListOutput } from '@repo/contracts';
import type { OperationId } from '@repo/contracts/operations';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { z } from 'zod';
import type { OperationParams, OperationTokenResult } from './implementations';
import { parseResult } from './params';

export const listSession = 'session.list';

export type SessionListOperationResult =
  | SessionListCompactOutput
  | SessionListOutput;

const SessionListRemoteOutput = z.union([
  SessionListCompactOutput,
  SessionListOutput,
]);

export function parseSessionListResult(
  params: OperationParams<'session.list'>,
  result: SessionListOperationResult | Json,
): Promise<SessionListOperationResult> {
  return params.view === 'full'
    ? SessionListOutput.parseAsync(result)
    : SessionListCompactOutput.parseAsync(result);
}

export function parseRemoteOperationResult(
  id: OperationId,
  params: OperationParams,
  result: Json,
): Promise<OperationTokenResult> {
  if (id === listSession)
    return 'view' in params && params.view === 'full'
      ? SessionListOutput.parseAsync(result)
      : SessionListRemoteOutput.parseAsync(result);

  return parseResult(id, result);
}

export function isCompactSessionList(
  value: OperationTokenResult,
): value is SessionListCompactOutput {
  if (value === null || typeof value !== 'object' || !('sessions' in value))
    return false;

  const first = value.sessions[0];

  return first !== undefined && 'projectName' in first;
}
