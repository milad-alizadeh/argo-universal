import { expect } from 'vitest';
import { Conversations } from '../src/conversation';
import type { HttpServerOptions } from '../src/engine/http-server';
import { ManagedMcpServers } from '../src/mcp';
import { SessionTokens } from '../src/operations';
import { BaseBranchPort, HookPort } from '../src/plugins';
import { input } from './engine-model-fixtures';
import * as model from './engine-model-state';

export function expectListeningOptions(): void {
  expect(model.startHttpServerCalls).toEqual([
    expect.objectContaining({
      input: listeningInput(),
    }),
  ]);
}

function listeningInput(): HttpServerOptions {
  return {
    ...listenerIdentity,

    database: model.mockDatabase,
    sessions: expect.anything(),
    conversation: expect.any(Conversations),
    sessionTokens: expect.any(SessionTokens),
    mcpServers: expect.any(ManagedMcpServers),
    databaseWriter: expect.anything(),
    registry: expect.anything(),
    commandAdmission: expect.any(AbortController),
    hookPort: expect.any(HookPort),
    baseBranchPort: expect.any(BaseBranchPort),
    ...defaultAgentOptions,
  };
}

const listenerIdentity = {
  createId: input.createId,
  now: input.now,
  home: input.home,
  port: 7337,
  version: '1.2.3',
  startedAt: input.startedAt,
};

const defaultAgentOptions = {
  acp: undefined,
};
