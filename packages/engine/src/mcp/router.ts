import {
  McpBrokerCall,
  McpBrokerResult,
  McpBrokerTarget,
  McpBrokerTools,
} from '@repo/contracts/mcp/broker';
import type { SessionTokens } from '../operations';
import { publicProcedure, router, routerFactory } from '../rpc';
import type { ManagedMcpServers, McpCaller } from './managed-mcp';

export type McpBrokerDeps = {
  mcpServers: ManagedMcpServers;
  sessionTokens: SessionTokens;
};

/*
 * What one managed server's broker calls, over the same control connection `argo mcp` uses. Only a live Session's
 * broker token reaches it, and the Session it was issued to decides which sign-ins it may call as; the Session's own
 * token, the user's control token and anything else broker nothing. These are not Operations: an Agent reaches
 * them as its own tool calls, and every one is checked against what this Server has connected (ADR-0044's exception for
 * what is not the registry's).
 */
export const createMcpBrokerRouter = routerFactory((deps: McpBrokerDeps) =>
  router({
    tools: publicProcedure
      .input(McpBrokerTarget)
      .output(McpBrokerTools)
      .query(({ ctx, input }) =>
        deps.mcpServers.tools(callerOf(deps, ctx.token), input.server),
      ),
    callTool: publicProcedure
      .input(McpBrokerCall)
      .output(McpBrokerResult)
      .mutation(({ ctx, input }) =>
        deps.mcpServers.call(callerOf(deps, ctx.token), input),
      ),
  }),
);

const callerOf = (deps: McpBrokerDeps, token: string | undefined): McpCaller =>
  deps.sessionTokens.requireBroker(token);
