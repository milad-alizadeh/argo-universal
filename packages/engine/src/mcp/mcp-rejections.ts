import { createRejectionCounter } from '@repo/machine-log';
import type { z } from 'zod';

/*
 * How this Server reads what an MCP server or its authorization server answered. Both are outside data, so a value
 * that fails its schema is rejected, reported and counted rather than reaching the person as a `ZodError`
 * (`CODING_STANDARDS.md`, Adapters). The refusal is what the person is told, and what the count is reported with.
 */
export type McpRejections = {
  // A value already read, checked against its schema.
  accepted: <T>(parsed: z.ZodSafeParseResult<T>, refusal: string) => T;
  // An HTTP reply's body, read and checked. A body that is not JSON at all is the same rejection, not a second kind.
  body: <T>(
    schema: z.ZodType<T>,
    reply: Response,
    refusal: string,
  ) => Promise<T>;
};

export function mcpRejections(label: string): McpRejections {
  const rejections = createRejectionCounter(label);

  const accepted = <T>(parsed: z.ZodSafeParseResult<T>, refusal: string): T => {
    if (parsed.success) return parsed.data;
    rejections.report(refusal, parsed.error.issues);
    throw new Error(refusal);
  };

  return {
    accepted,
    body: async <T>(
      schema: z.ZodType<T>,
      reply: Response,
      refusal: string,
    ): Promise<T> =>
      accepted(schema.safeParse(await reply.json().catch(() => null)), refusal),
  };
}
