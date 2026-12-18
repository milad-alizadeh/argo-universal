import { expect, it } from 'vitest';
import { toolCallFacts } from './feed-row-facts';
import { call } from './feed-row-facts.mocks';
import { mcpToolSource } from './mcp-tool-source';
import { recordedClaudeOperationIdentity } from './operation-call.mocks';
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

const feedOperation = 'session.feed';

const genericLabel = 'Argo Operation';

const unknownOperation = 'unknown.operation';

const plainTitle = 'Find the icon';

const pluginOperation = 'home.switchLight';

const pluginLabel = 'Switch a light or room';

const fixtureAgent = 'example-agent';

const input = { id: feedOperation, params: { limit: 2 } };

const wrapped = { server, tool: 'operation_run', arguments: input };

it.each([
  { name: feedOperation, rawInput: input.params },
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
    rawInput: { id: unknownOperation },
  });

  expect(toolCallTitle(row)).toBe(genericLabel);
  expect(toolCallTitle(row, true)).toBe(genericLabel);
});

it('uses the catalog label on an exact discovery call', () => {
  const row = call({
    name: 'operation_list',
    title: `${server}: operation_list`,
    rawInput: { id: feedOperation },
  });

  expect(toolCallTitle(row)).toBe(feedLabel);
});

it.each([
  { rawInput: {}, expected: 'Get screenshot' },
  {
    rawInput: {
      server: 'figma-688241988e5d4453b682b7a37ad4ac62',
      serverDisplayName: 'Figma Design',
      tool: 'get_screenshot',
      arguments: {},
    },
    expected: 'Get screenshot',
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
  expect(toolCallTitle(call({ name: 'Search', title: plainTitle }))).toBe(
    plainTitle,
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

  expect(toolCallTitle(discovery)).toBe(genericLabel);
  expect(toolCallFacts(discovery).operation?.icon).toBe('tool');
  expect(toolCallTitle(waiting)).toBe(genericLabel);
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

  expect(toolCallTitle(row)).toBe(genericLabel);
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
  expect(toolCallTitle(foreign)).toBe('Operation run');
  expect(mcpToolSource(foreign)?.server).toBe('Other');
  expect(isTodoCall({ ...foreign, rawInput: { id: 'session.setTodos' } })).toBe(
    false,
  );
});

it('uses the Plugin catalog result for exact discovery', () => {
  const rawInput = { id: pluginOperation };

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
    rawOutput: [{ id: rawInput.id, label: pluginLabel }],
  });

  expect(toolCallTitle(engine)).toBe(pluginLabel);
  expect(
    toolCallTitle(presentOperation(agent, operationRecords([engine]))),
  ).toBe(pluginLabel);
});

it('keeps a plain Tool call with server and tool arguments', () => {
  const row = call({
    name: 'Search',
    title: plainTitle,
    rawInput: { server: 'figma', tool: 'get_screenshot' },
  });

  expect(toolCallTitle(row)).toBe(plainTitle);
});

it('uses a generic label for an unresolved unwrapped Argo call', () => {
  const row = call({
    name: 'operation_run',
    title: 'operation_run',
    rawInput: { id: unknownOperation },
  });

  expect(toolCallTitle(row)).toBe(genericLabel);
});

it('can name a Plugin call from the catalog without a matching Engine row', () => {
  const row = call({
    name: 'operation_list',
    title: `${server}: operation_list`,
    rawInput: { id: pluginOperation },
  });

  const catalog = new Map([
    [pluginOperation, { label: pluginLabel, icon: 'tool' as const }],
  ]);

  expect(unrecordedPluginOperations([row])).toEqual([pluginOperation]);
  expect(toolCallTitle(presentCatalogOperation(row, catalog))).toBe(
    pluginLabel,
  );
});

it.each([
  {
    status: 'completed',
    rawInput: {
      id: 'session.feed',
      params: {
        sessionId: 'remote-session',
        server: 'eb9ba1a2-9ad7-4c63-989e-6cd83ff22562',
        limit: 3,
      },
    },
    label: feedLabel,
    icon: 'message',
  },
  {
    status: 'completed',
    rawInput: {
      id: 'session.listSlashCommands',
      params: { agent: fixtureAgent },
    },
    label: 'List Slash commands',
    icon: 'sparkle',
  },
  {
    status: 'in_progress',
    rawInput: {
      id: 'session.new',
      params: { agent: fixtureAgent, checkout: { type: 'worktree' } },
    },
    label: 'Start Session',
    icon: 'new-session',
  },
  {
    status: 'completed',
    rawInput: {
      id: 'session.new',
      params: { agent: fixtureAgent, checkout: { type: 'worktree' } },
    },
    label: 'Start Session',
    icon: 'new-session',
  },
  {
    status: 'in_progress',
    rawInput: undefined,
    label: genericLabel,
    icon: 'tool',
  },
  {
    status: 'completed',
    rawInput: { id: unknownOperation },
    label: genericLabel,
    icon: 'tool',
  },
] as const)(
  'presents Claude MCP calls as $label while $status',
  ({ status, rawInput, label, icon }) => {
    const row = call({
      ...recordedClaudeOperationIdentity,
      kind: 'other',
      state: status === 'in_progress' ? 'open' : 'settled',
      status,
      rawInput,
    });

    expect(toolCallTitle(row)).toBe(label);
    expect(toolCallFacts(row).operation?.icon).toBe(icon);
  },
);

// codex-acp stores the normalized name and wraps its Operation input.
it.each(['in_progress', 'completed'] as const)(
  'presents the recorded Codex input while %s',
  (status) => {
    const row = call({
      name: 'operation_run',
      title: `${server}: operation_run`,
      state: status === 'in_progress' ? 'open' : 'settled',
      status,
      rawInput: { ...wrapped, arguments: { id: 'agent.getUsage' } },
    });

    expect(toolCallTitle(row)).toBe('Read Usage limits');
    expect(toolCallFacts(row).operation?.icon).toBe('agent');
  },
);
