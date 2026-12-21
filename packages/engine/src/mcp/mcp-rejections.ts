import { createRejectionCounter } from '@repo/machine-log';
import type { z } from 'zod';

/*
 * How this Server reads what an MCP server or its authorization server answered. Both are outside data, so a value
 * that fails its schema is rejected, reported and counted rather than crashing with a `ZodError` the person cannot
 * read (`CODING_STANDARDS.md`, Adapters). The refusal is what the person is told, and what the count is labelled by.
 */
export type McpAcceptor = <T>(
  parsed: z.ZodSafeParseResult<T>,
  refusal: string,
) => T;

export function mcpRejections(label: string): McpAcceptor {
  const rejections = createRejectionCounter(label);

  return <T>(parsed: z.ZodSafeParseResult<T>, refusal: string): T => {
    if (parsed.success) return parsed.data;
    rejections.report(refusal, parsed.error.issues);
    throw new Error(refusal);
  };
}

// A body that is not JSON at all fails the schema it was read for, and is counted as that same rejection.
export const bodyOf = (reply: Response): Promise<unknown> =>
  reply.json().catch(() => null);
