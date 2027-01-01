import {
  McpBrokerResult,
  McpBrokerTools,
  type McpBrokerCall,
} from '@repo/contracts/mcp/broker';
import {
  OperationExecution,
  OperationInputRow,
  OperationRow,
  OperationRunResponse,
  PluginInstruction,
  type OperationRunRequest,
} from '@repo/contracts/operations/control';
import { z } from 'zod';
import { connectControl } from './control-connection';
import { readControlResponse } from './control-response';

// Leave transport overhead beyond the Engine's ninety-second observation cap.
const waitRequestTimeoutMs = 100_000;

export type RunRequest = OperationRunRequest;

// The Server's control procedures, answered complete and checked against their envelopes; results stay JSON.
export type ControlClient = {
  list: (filter: string | undefined) => Promise<OperationRow[]>;
  inputSchema: (id: string) => Promise<OperationInputRow[]>;
  instructions: () => Promise<PluginInstruction[]>;
  run: (request: RunRequest) => Promise<OperationRunResponse>;
  wait: (id: string, timeoutMs?: number) => Promise<OperationExecution>;
  /*
   * What one managed MCP server's broker asks for (ADR-0065). Only the broker-scoped token Argo put in the broker's
   * entry reaches these, and the Session it was issued to decides which Project's grants apply; the Session's own
   * token brokers nothing (`mcp/router.ts`).
   */
  mcpTools: (server: string) => Promise<McpBrokerTools>;
  mcpCall: (request: McpBrokerCall) => Promise<McpBrokerResult>;
};

// What a control command reads and writes: standard output and the Server's control procedures.
export type CommandIo = {
  write: (line: string) => void;
  client: ControlClient;
};

const listOperations = async (
  filter: string | undefined,
): Promise<OperationRow[]> =>
  readControlResponse(
    z.array(OperationRow),
    await (await connectControl()).operations.list.query({ filter }),
  );

const readOperationInput = async (id: string): Promise<OperationInputRow[]> =>
  readControlResponse(
    z.array(OperationInputRow),
    await (await connectControl()).operations.inputSchema.query({ id }),
  );

const readInstructions = async (): Promise<PluginInstruction[]> =>
  readControlResponse(
    z.array(PluginInstruction),
    await (await connectControl()).operations.instructions.query(),
  );

const runOperation = async (
  request: RunRequest,
): Promise<OperationRunResponse> => {
  const control = await connectControl(waitRequestTimeoutMs);

  return readControlResponse(
    OperationRunResponse,
    await control.operations.run.mutate(request),
  );
};

const waitOperation = async (
  id: string,
  timeoutMs?: number,
): Promise<OperationExecution> => {
  const control = await connectControl(waitRequestTimeoutMs);

  return readControlResponse(
    OperationExecution,
    await control.operations.wait.mutate({ id, timeoutMs }),
  );
};

const readMcpTools = async (server: string): Promise<McpBrokerTools> =>
  readControlResponse(
    McpBrokerTools,
    await (await connectControl()).mcp.tools.query({ server }),
  );

const callMcpTool = async (
  request: McpBrokerCall,
): Promise<McpBrokerResult> => {
  const control = await connectControl(waitRequestTimeoutMs);

  return readControlResponse(
    McpBrokerResult,
    await control.mcp.callTool.mutate(request),
  );
};

// Finds the Server and reads the token only when a command first calls it, so a usage error needs no Server.
export const createControlClient = (): ControlClient => ({
  list: listOperations,
  inputSchema: readOperationInput,
  instructions: readInstructions,
  run: runOperation,
  wait: waitOperation,
  mcpTools: readMcpTools,
  mcpCall: callMcpTool,
});
