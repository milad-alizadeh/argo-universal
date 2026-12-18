import { expect, it } from 'vitest';
import { call } from './feed-row-facts.mocks';
import {
  callError,
  callFields,
  fieldLabel,
  resultFields,
} from './tool-call-fields';

const argo = 'argo-e998a34297004e808319cc59295d24a0';

const lease = {
  id: 'simulator.lease',
  params: { sessionId: 'e998a342-9700-4e80-8319-cc59295d24a0' },
};

it.each([
  ['sessionId', 'Session'],
  ['udid', 'UDID'],
  ['id', 'ID'],
  ['projectId', 'Project'],
  ['followThrough', 'Follow through'],
  ['max_results', 'Max results'],
  ['url', 'URL'],
])('labels %s as %s', (key, label) => {
  expect(fieldLabel(key)).toBe(label);
});

it('shows an Argo Operation’s params, not its id and params wrapper', () => {
  const row = call({
    name: 'operation_run',
    title: `${argo}: operation_run`,
    rawInput: lease,
  });

  expect(callFields(row)).toEqual([
    { label: 'Session', value: lease.params.sessionId },
  ]);
});

it('shows an MCP call’s arguments, not its server and tool', () => {
  const row = call({
    name: 'get_screenshot',
    title: 'figma-1: get_screenshot',
    rawInput: {
      server: 'figma-1',
      tool: 'get_screenshot',
      arguments: { nodeId: '1:12', scale: 2, dark: true, tags: ['a'] },
    },
  });

  expect(callFields(row)).toEqual([
    { label: 'Node', value: '1:12' },
    { label: 'Scale', value: '2' },
    { label: 'Dark', value: 'true' },
    { label: 'Tags', value: '["a"]' },
  ]);
});

it('reads a failed call’s error as prose', () => {
  const error = 'This Mac has 3 Simulators in use.';

  for (const rawOutput of [{ error }, { message: error }, error]) {
    expect(callError(call({ status: 'failed', rawOutput }))).toBe(error);
  }

  expect(callError(call({ status: 'completed', rawOutput: { error } }))).toBe(
    undefined,
  );
});

it('reads a result object, or JSON text of one, as fields', () => {
  expect(
    resultFields(
      call({
        status: 'completed',
        rawOutput: { udid: '8F2C', name: 'iPhone 17 Pro' },
      }),
    ),
  ).toEqual({
    fields: [
      { label: 'UDID', value: '8F2C' },
      { label: 'Name', value: 'iPhone 17 Pro' },
    ],
  });
  expect(
    resultFields(call({ status: 'completed', rawOutput: '{"ok":true}' })),
  ).toEqual({ fields: [{ label: 'Ok', value: 'true' }] });
});

it('reads a plain result as text', () => {
  expect(
    resultFields(call({ status: 'completed', rawOutput: 'Done.' })),
  ).toEqual({ text: 'Done.' });
});

it('gives a call with no result no outcome', () => {
  expect(
    resultFields(call({ status: 'completed', rawOutput: undefined })),
  ).toBe(undefined);
});
