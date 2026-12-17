import { operations } from '@repo/contracts/operations';
import { expect, it } from 'vitest';
import { call } from './feed-row-facts.mocks';
import { mcpToolSource } from './mcp-tool-source';
import { genericArgoOperation } from './operation-call';

const argo = 'argo-e998a34297004e808319cc59295d24a0';

const figma = 'figma-688241988e5d4453b682b7a37ad4ac62';

const lease = { id: 'simulator.lease', params: { sessionId: 's' } };

it.each([
  { name: `mcp__${argo}__operation_run`, rawInput: lease },
  {
    name: 'operation_run',
    rawInput: { server: argo, tool: 'operation_run', arguments: lease },
  },
])('names an Argo call as Argo and its Operation, not $name', (fields) => {
  const source = mcpToolSource(
    call({ ...fields, title: `${argo}: operation_run` }),
  );

  expect(source).toEqual({
    title: 'Argo',
    name: operations['simulator.lease'].label,
  });
  expect(JSON.stringify(source)).not.toMatch(/argo-|operation_run/);
});

it('names an Argo call with no Operation id generically', () => {
  const row = call({
    name: 'operation_run',
    title: `${argo}: operation_run`,
    rawInput: { waitId: 'w' },
  });

  expect(mcpToolSource(row)).toEqual({
    title: 'Argo',
    name: genericArgoOperation.label,
  });
});

it('names another server’s call by its server and tool', () => {
  const row = call({
    name: 'get_screenshot',
    title: `${figma}: get_screenshot`,
    rawInput: {},
  });

  expect(mcpToolSource(row)).toEqual({
    title: 'MCP tool',
    name: `${figma}: get_screenshot`,
  });
});

it('gives a call that is not MCP no source', () => {
  expect(mcpToolSource(call({ name: 'Read', title: 'Read a.txt' }))).toBe(
    undefined,
  );
});
