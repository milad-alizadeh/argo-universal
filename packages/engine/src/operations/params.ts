import { operations, type OperationId } from '@repo/contracts/operations';
import {
  agentOperations,
  catalogLine,
  operationUsage,
} from '@repo/contracts/operations/catalog';
import type { Json } from '@repo/contracts/plugins/hook-protocol';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import type {
  OperationParams,
  OperationResult,
  OperationTokenResult,
} from './implementations';

// The registry read per Operation id, so a generic id keeps its own params and result types.
const schemas: {
  [Id in OperationId]: {
    params: z.ZodType<OperationParams<Id>>;
    result: z.ZodType<OperationResult<Id>>;
  };
} = operations;

export function validateParams<Id extends OperationId>(
  id: Id,
  params: Json,
): OperationParams<Id> {
  try {
    return schemas[id].params.parse(params);
  } catch (cause) {
    if (!(cause instanceof z.ZodError)) throw cause;
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `${z.prettifyError(cause)}\n${operationUsage(operations[id])}`,
      cause,
    });
  }
}

// Levenshtein distance: how many single-character edits turn one string into the other.
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (const [i, left] of a.split('').entries()) {
    const next = [i + 1];

    for (const [j, right] of b.split('').entries())
      next.push(
        Math.min(
          (row[j + 1] ?? 0) + 1,
          (next[j] ?? 0) + 1,
          (row[j] ?? 0) + (left === right ? 0 : 1),
        ),
      );

    row = next;
  }

  return row[b.length] ?? 0;
}

const closestCount = 3;

// The Operations an Agent may run whose ids are nearest the one it guessed, as catalog lines.
function closestEntries(id: string): string[] {
  const wanted = id.toLowerCase();

  return agentOperations()
    .map((operation) => ({
      operation,
      edits: editDistance(wanted, operation.id.toLowerCase()),
    }))
    .toSorted((a, b) => a.edits - b.edits)
    .slice(0, closestCount)
    .map(({ operation }) => catalogLine(operation));
}

// The Server takes any id and looks it up, so an unknown one is a caller's usage error that names the nearest ones.
export function requireOperationId(id: string): OperationId {
  const known = Object.values(operations).find(
    (operation) => operation.id === id,
  );

  if (!known)
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: [
        `Unknown Operation ${id}. Closest:`,
        ...closestEntries(id),
        'Search others with operation_list or argo operations.',
      ].join('\n'),
    });

  return known.id;
}

// An implementation's typed result still passes its registry result before it leaves the Server.
export function parseResult<Id extends OperationId>(
  id: Id,
  result: OperationTokenResult<Id> | Json,
): Promise<OperationResult<Id>> {
  return schemas[id].result.parseAsync(result);
}
