import type { SessionConfigOption } from '@agentclientprotocol/sdk/unstable';
import {
  configurationChoices,
  type SessionConfigOption as ArgoConfigOption,
} from '@repo/contracts';
import { expect, it } from 'vitest';
import { readAcpConfiguration } from './acp-configuration';

type Select = Extract<SessionConfigOption, { type: 'select' }>;

const defaultModel = {
  value: 'default',
  name: 'Default',
  description: 'Opus 5.5',
};

const opus = { value: 'opus', name: 'Opus 5.5' };

const haiku = { value: 'haiku', name: 'Haiku 4.5' };

const model = {
  id: 'model',
  category: 'model',
  name: 'Model',
  type: 'select',
  currentValue: 'default',
  options: [defaultModel, opus, haiku],
} satisfies Select;

function read(option: Select): Extract<ArgoConfigOption, { type: 'select' }> {
  const [parsed] = readAcpConfiguration([option], {
    report: (_message, error) => {
      throw error;
    },
  });

  if (parsed?.type !== 'select') throw new Error('Expected a select option');

  return parsed;
}

it('shows the concrete model for an Agent default with an exact name match', () => {
  const option = read(model);

  expect(option.currentValue).toBe('opus');
  expect(configurationChoices(option).map(({ value }) => value)).toEqual([
    'opus',
    'haiku',
  ]);
});

it.each([
  { ...model, options: [{ ...defaultModel, description: 'opus 5.5' }, opus] },
  { ...model, options: [{ ...defaultModel, description: 'Opus 5.5 ' }, opus] },
  { ...model, options: [{ ...defaultModel, description: undefined }, opus] },
  { ...model, id: 'effort', category: 'thought_level' as const },
])(
  'keeps choices and the current value without an exact model match',
  (input) => {
    const option = read(input);

    expect(option.currentValue).toBe('default');
    expect(configurationChoices(option)).toEqual(input.options);
  },
);

it('folds a default across model groups and keeps the active concrete model', () => {
  const option = read({
    ...model,
    currentValue: 'haiku',
    options: [
      { group: 'aliases', name: 'Aliases', options: [defaultModel, haiku] },
      { group: 'current', name: 'Current', options: [opus] },
    ],
  });

  expect(option.currentValue).toBe('haiku');
  expect(option.options).toEqual([
    { groupId: 'aliases', name: 'Aliases', options: [haiku] },
    { groupId: 'current', name: 'Current', options: [opus] },
  ]);
});
