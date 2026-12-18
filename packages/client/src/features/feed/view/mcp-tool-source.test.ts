import { expect, it } from 'vitest';
import { call } from './feed-row-facts.mocks';
import { mcpToolSource } from './mcp-tool-source';

const argo = 'argo-e998a34297004e808319cc59295d24a0';

const figma = 'figma-688241988e5d4453b682b7a37ad4ac62';

const lease = { id: 'simulator.lease', params: { sessionId: 's' } };

it.each([
  { name: `mcp__${argo}__operation_run`, rawInput: lease },
  {
    name: 'operation_run',
    rawInput: { server: argo, tool: 'operation_run', arguments: lease },
  },
])('names Argo’s own server as Argo, not $name', (fields) => {
  const source = mcpToolSource(
    call({ ...fields, title: `${argo}: operation_run` }),
  );

  expect(source).toEqual({ argo: true, server: 'Argo' });
});

it('names another server without its scoped id', () => {
  const row = call({
    name: 'get_screenshot',
    title: `${figma}: get_screenshot`,
    rawInput: {},
  });

  expect(mcpToolSource(row)).toEqual({ argo: false, server: 'Figma' });
});

it('names another server in its own words when it gives them', () => {
  const row = call({
    name: 'get_screenshot',
    title: `${figma}: get_screenshot`,
    rawInput: {
      server: figma,
      serverDisplayName: 'Figma Design',
      tool: 'get_screenshot',
      arguments: {},
    },
  });

  expect(mcpToolSource(row)?.server).toBe('Figma Design');
});

it('names an unpaired Engine Operation row as Argo', () => {
  const row = call({
    id: 'argo:call-1',
    toolCallId: 'call-1',
    name: 'session.get',
    title: 'Read Session',
  });

  expect(mcpToolSource(row)).toEqual({ argo: true, server: 'Argo' });
});

it('gives a call that is not MCP no source', () => {
  expect(mcpToolSource(call({ name: 'Read', title: 'Read a.txt' }))).toBe(
    undefined,
  );
});
