import type { SessionConfigOption } from '@repo/contracts';
import { expect, it } from 'vitest';
import {
  checkoutName,
  isSwitchEnabled,
  modelName,
  otherSelections,
  switches,
} from './configuration-values';

it.each([
  ['Model', 'Model'],
  ['Model (recommended)', 'Model'],
  ['Model   (ReCoMmEnDeD) \t', 'Model'],
  ['Model\n(recommended)\n', 'Model'],
  ['Model (recommended) extra', 'Model (recommended) extra'],
  ['Model  ', 'Model  '],
  ['(recommended)', ''],
])('displays model label %j as %j', (name, expected) => {
  expect(modelName({ value: 'model', name })).toBe(expected);
});

it('uses the Agent short name before its full model label', () => {
  expect(
    modelName({
      value: 'model',
      name: 'Model (recommended)',
      _meta: { argo: { shortName: 'Short' } },
    }),
  ).toBe('Short');
});

it('has no model label without a choice', () => {
  expect(modelName()).toBe('');
});

it.each([
  ['/work/project///', 'project'],
  ['C:\\work\\project\\', 'project'],
  ['/work/project', 'project'],
  ['///', 'branch'],
  [undefined, 'branch'],
  ['', 'branch'],
])('displays worktree path %j as %j', (path, expected) => {
  expect(checkoutName({ newWorktree: true, branch: 'Branch', path })).toBe(
    expected,
  );
});

it('labels a Local Checkout independently of its path', () => {
  expect(
    checkoutName({
      newWorktree: false,
      branch: 'Branch',
      path: '/work/project',
    }),
  ).toBe('Local');
});

const selectOption = (
  configId: string,
  category?: string,
): SessionConfigOption => ({
  configId,
  name: configId,
  type: 'select',
  currentValue: 'one',
  category,
  options: [{ value: 'one', name: 'One' }],
});

it('leaves Claude Code’s Agent persona out of the plain rows', () => {
  const configOptions = [
    selectOption('agent'),
    selectOption('verbosity'),
    selectOption('model', 'model'),
  ];

  expect(otherSelections({ configOptions }).map((o) => o.configId)).toEqual([
    'verbosity',
  ]);
});

it('treats boolean-valued select options as switches rather than plain rows', () => {
  const configOptions: SessionConfigOption[] = [
    selectOption('model', 'model'),
    {
      configId: 'thinking',
      name: 'Thinking',
      type: 'select',
      category: 'thought_level',
      currentValue: 'true',
      options: [
        { value: 'false', name: 'Off' },
        { value: 'true', name: 'On' },
      ],
    },
    {
      configId: 'context',
      name: 'Context',
      type: 'select',
      category: 'model_config',
      currentValue: '300k',
      options: [
        { value: '300k', name: '300K' },
        { value: '1m', name: '1M' },
      ],
    },
    {
      configId: 'fast',
      name: 'Fast',
      type: 'select',
      category: 'model_config',
      currentValue: 'false',
      options: [
        { value: 'false', name: 'Off' },
        { value: 'true', name: 'Fast' },
      ],
    },
  ];

  expect(otherSelections({ configOptions }).map((o) => o.configId)).toEqual([
    'context',
  ]);
  expect(
    switches({ configOptions }).map((o) => [o.configId, isSwitchEnabled(o)]),
  ).toEqual([
    ['thinking', true],
    ['fast', false],
  ]);
});
