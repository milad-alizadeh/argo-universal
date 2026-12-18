import { expect, it } from 'vitest';
import { call } from '../view/feed-row-facts.mocks';
import { toolCallIcon } from './tool-call-icon';

const figma = 'figma-688241988e5d4453b682b7a37ad4ac62';

it('draws another server’s MCP tool as a package', () => {
  const row = call({
    name: 'get_screenshot',
    title: `${figma}: get_screenshot`,
    rawInput: {},
  });

  expect(toolCallIcon(row)).toBe('mcp');
});

it('keeps the generic tool glyph for a call that is not MCP', () => {
  expect(
    toolCallIcon(call({ name: 'Think', title: 'Think', kind: 'think' })),
  ).toBe('tool');
});
