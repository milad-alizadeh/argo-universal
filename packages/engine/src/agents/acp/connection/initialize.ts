import type {
  ClientCapabilities,
  ClientContext,
  InitializeResponse,
} from '@agentclientprotocol/sdk/unstable';
import { advertiseAsyncTasks } from './async-tasks';
import type { createAcpResponseReaders } from './response-readers';

type Readers = ReturnType<typeof createAcpResponseReaders>;

const clientCapabilities: ClientCapabilities = {
  auth: { terminal: true },
  session: { configOptions: { boolean: {} }, notices: {}, compaction: {} },
  elicitation: { form: {} },
  // Without it, claude-agent-acp and codex-acp draw a child Session's work as plain tool calls.
  subagents: {},
  /*
   * `terminal_output_delta`: claude-agent-acp omits background command completion without it.
   * `parameterizedModelPicker`: Cursor flattens model parameters into bracketed variant IDs without it.
   * `subagents`: Cursor's ACP SDK strips unknown top-level clientCapabilities, so it also checks `_meta.subagents`.
   */
  _meta: {
    terminal_output_delta: true,
    parameterizedModelPicker: true,
    subagents: {},
  },
};

const negotiate = async (
  agent: ClientContext,
  readers: Readers,
  capabilities: ClientCapabilities,
): Promise<InitializeResponse> => {
  const response = readers.initialize.parse(
    await agent.request<unknown>('initialize', {
      protocolVersion: 1,
      clientCapabilities: capabilities,
    }),
  );

  if (response.protocolVersion < 1)
    throw new Error('Agent requires ACP protocol version 1 or newer');

  return response;
};

export const negotiateAcpInitialize = (
  agent: ClientContext,
  readers: Readers,
): Promise<InitializeResponse> =>
  negotiate(
    agent,
    readers,
    advertiseAsyncTasks({ ...clientCapabilities, terminal: true }),
  );
