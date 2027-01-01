import { z } from 'zod';

/*
 * What one managed MCP server's broker and the Server say to each other (ADR-0065). The broker is a stdio MCP
 * server the Agent starts per Session; it holds no credential and forwards every call over the control connection,
 * which proves the Session through its own token. The vendor's tool descriptors and results pass through unchanged.
 */
export const McpBrokerTarget = z.strictObject({ server: z.string().min(1) });

export type McpBrokerTarget = z.infer<typeof McpBrokerTarget>;

export const McpBrokerTools = z.strictObject({
  name: z.string(),
  instructions: z.string().nullable(),
  tools: z.array(z.json()),
});

export type McpBrokerTools = z.infer<typeof McpBrokerTools>;

export const McpBrokerCall = z.strictObject({
  server: z.string().min(1),
  tool: z.string().min(1),
  arguments: z.record(z.string(), z.json()).optional(),
});

export type McpBrokerCall = z.infer<typeof McpBrokerCall>;

// A tool's result, as the vendor answered it.
export const McpBrokerResult = z.record(z.string(), z.json());

export type McpBrokerResult = z.infer<typeof McpBrokerResult>;

// The CLI command one broker process runs as, followed by the id of the server it serves.
export const mcpBrokerCommand = 'mcp-broker';
