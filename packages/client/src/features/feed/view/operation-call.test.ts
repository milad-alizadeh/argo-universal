import { expect, it } from 'vitest';
import { toolCallFacts } from './feed-row-facts';
import { call } from './feed-row-facts.mocks';
import {
  operationRecords,
  presentCatalogOperation,
  presentOperation,
  unrecordedPluginOperations,
} from './operation-records';
import { isTodoCall } from './todo-call';
import { toolCallTitle } from './tool-call-title';

const server = 'argo-688241988e5d4453b682b7a37ad4ac62';

const feedLabel = 'Read Session messages';

const input = { id: 'session.feed', params: { limit: 2 } };

const wrapped = { server, tool: 'operation_run', arguments: input };

it.each([
  { name: 'session.feed', rawInput: input.params },
  { name: 'operation_run', rawInput: input },
  { name: `${server}: operation_run`, rawInput: wrapped },
])('names and illustrates Session messages for $name', (fields) => {
  const row = call({ ...fields, title: 'MCP call', kind: 'execute' });

  expect(toolCallTitle(row)).toBe(feedLabel);
  expect(toolCallTitle(row, true)).toBe(feedLabel);
  expect(toolCallFacts(row).operation?.icon).toBe('message');
});

it('uses a generic label for an unknown Argo Operation', () => {
  const row = call({
    name: 'operation_run',
    title: `${server}: operation_run`,
    rawInput: { id: 'unknown.operation' },
  });

  expect(toolCallTitle(row)).toBe('Argo Operation');
  expect(toolCallTitle(row, true)).toBe('Argo Operation');
});

it('uses the catalog label on an exact discovery call', () => {
  const row = call({
    name: 'operation_list',
    title: `${server}: operation_list`,
    rawInput: { id: 'session.feed' },
  });

  expect(toolCallTitle(row)).toBe(feedLabel);
});

it.each([
  { rawInput: {}, expected: 'Figma · Get screenshot' },
  {
    rawInput: {
      server: 'figma-688241988e5d4453b682b7a37ad4ac62',
      serverDisplayName: 'Figma Design',
      tool: 'get_screenshot',
      arguments: {},
    },
    expected: 'Figma Design · Get screenshot',
  },
])('names a third-party MCP call $expected', ({ rawInput, expected }) => {
  const row = call({
    name: 'get_screenshot',
    title: 'figma-688241988e5d4453b682b7a37ad4ac62: get_screenshot',
    rawInput,
  });

  expect(toolCallTitle(row)).toBe(expected);
  expect(toolCallTitle(row, true)).toBe(expected);
});

it('keeps the Agent title for a plain Tool call', () => {
  expect(toolCallTitle(call({ name: 'Search', title: 'Find the icon' }))).toBe(
    'Find the icon',
  );
});

it('uses the generic label for discovery and waiting without an id', () => {
  const discovery = call({
    name: 'operation_list',
    rawInput: { filter: 'session' },
  });

  const waiting = call({
    name: 'operation_run',
    rawInput: { ...wrapped, arguments: { waitId: 'work' } },
  });

  expect(toolCallTitle(discovery)).toBe('Argo Operation');
  expect(toolCallFacts(discovery).operation?.icon).toBe('tool');
  expect(toolCallTitle(waiting)).toBe('Argo Operation');
  expect(toolCallFacts(waiting).operation?.icon).toBe('tool');
});

it.each([
  { name: `${server}: operation_run`, rawInput: { ...wrapped, arguments: {} } },
  { name: 'operation_run', rawInput: { params: { limit: 2 } } },
])('names an operation_run call without an Operation id', (fields) => {
  const row = call({
    ...fields,
    title: `${server}: operation_run`,
    kind: 'execute',
  });

  expect(toolCallTitle(row)).toBe('Argo Operation');
  expect(toolCallFacts(row).operation?.icon).toBe('tool');
});

it('shares a recorded Plugin Operation label and icon with its Agent call', () => {
  const name = 'github.discover';

  const agent = call({
    name: 'operation_run',
    rawInput: { ...wrapped, arguments: { id: name } },
    title: 'operation_run',
  });

  const engine = call({
    id: 'argo:plugin-call',
    toolCallId: 'plugin-call',
    name,
    title: 'Find pull requests',
    _meta: { argo: { operationIcon: 'pull-request' } },
  });

  const records = operationRecords([agent, engine]);
  const shown = presentOperation(agent, records);

  expect(toolCallTitle(shown)).toBe('Find pull requests');
  expect(toolCallFacts(shown).operation?.icon).toBe('pull-request');
  expect(shown.rawInput).toBe(agent.rawInput);
  expect(presentOperation(agent, records)).toBe(shown);
  expect(
    presentOperation({ ...agent, turnId: 'other-turn' }, records).title,
  ).toBe('operation_run');
});

it('uses the server in a Claude MCP title before applying Argo presentation', () => {
  const base = { name: 'operation_run', rawInput: input };
  const foreign = call({ ...base, title: 'other: operation_run' });

  const argo = call({ ...base, title: `${server}: operation_run` });

  expect(toolCallTitle(argo)).toBe(feedLabel);
  expect(toolCallTitle(foreign)).toBe('Other · Operation run');
  expect(isTodoCall({ ...foreign, rawInput: { id: 'session.setTodos' } })).toBe(
    false,
  );
});

it('uses the Plugin catalog result for exact discovery', () => {
  const rawInput = { id: 'home.switchLight' };
  const agent = call({
    name: 'operation_list',
    title: `${server}: operation_list`,
    rawInput,
  });
  const engine = call({
    id: 'argo:discovery',
    toolCallId: 'discovery',
    name: 'operations.list',
    title: 'Discover Operations',
    rawInput,
    rawOutput: [{ id: rawInput.id, label: 'Switch a light or room' }],
  });

  expect(toolCallTitle(engine)).toBe('Switch a light or room');
  expect(
    toolCallTitle(presentOperation(agent, operationRecords([engine]))),
  ).toBe('Switch a light or room');
});

it('keeps a plain Tool call with server and tool arguments', () => {
  const row = call({
    name: 'Search',
    title: 'Find the icon',
    rawInput: { server: 'figma', tool: 'get_screenshot' },
  });

  expect(toolCallTitle(row)).toBe('Find the icon');
});

it('uses a generic label for an unresolved unwrapped Argo call', () => {
  const row = call({
    name: 'operation_run',
    title: 'operation_run',
    rawInput: { id: 'unknown.operation' },
  });

  expect(toolCallTitle(row)).toBe('Argo Operation');
});

it('can name a Plugin call from the catalog without a matching Engine row', () => {
  const row = call({
    name: 'operation_list',
    title: `${server}: operation_list`,
    rawInput: { id: 'home.switchLight' },
  });
  const catalog = new Map([
    [
      'home.switchLight',
      { label: 'Switch a light or room', icon: 'tool' as const },
    ],
  ]);

  expect(unrecordedPluginOperations([row])).toEqual(['home.switchLight']);
  expect(toolCallTitle(presentCatalogOperation(row, catalog))).toBe(
    'Switch a light or room',
  );
});
