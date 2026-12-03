import { newSessionCatalogs } from '@repo/mocks/app';
import type { ComponentProps } from 'react';
import {
  composerFastModeConfiguration,
  composerLongListConfiguration,
  composerLongSettingsOptions,
  composerUnlistedEffortConfiguration,
} from '../../../../../mocks/composer-mock';
import type { ComposerAgentModelControl } from './composer-configuration';

// The control declares no callback of its own: the picker's callbacks travel inside the configuration.
type ConfigurationFixture = ComponentProps<typeof ComposerAgentModelControl>;

// A fixture stays plain data, so choosing an Agent here changes nothing.
const choose = (): void => {};

// Before Send the picker also offers the Agent; an open Session keeps its Agent fixed.
const agentChoices = {
  agents: newSessionCatalogs.bothAvailable,
  onChange: choose,
  onAdd: choose,
};

// An Agent whose effort is set to a value its own catalog does not list.
export const defaultEffortConfiguration = {
  configuration: composerUnlistedEffortConfiguration,
  disabled: false,
} satisfies ConfigurationFixture;

// Enough Agents and models that both lists scroll inside the picker.
export const longListsConfiguration = {
  configuration: composerLongListConfiguration,
  disabled: false,
} satisfies ConfigurationFixture;

// Fast mode on, which the trigger and the picker both say.
export const fastModeConfiguration = {
  configuration: composerFastModeConfiguration(true),
  disabled: false,
} satisfies ConfigurationFixture;

// The Agent's other select options sit in Configure beside its model and effort.
export const otherOptionsConfiguration = {
  configuration: {
    ...composerUnlistedEffortConfiguration,
    configOptions: [
      ...composerUnlistedEffortConfiguration.configOptions,
      ...composerLongSettingsOptions,
    ],
  },
  disabled: false,
} satisfies ConfigurationFixture;

// New Session: the same Drill adds the Agent row above the model.
export const newSessionConfiguration = {
  configuration: { ...composerUnlistedEffortConfiguration, agentChoices },
  disabled: false,
} satisfies ConfigurationFixture;

// The Session opens and takes this device's last choices: the options are still loading.
export const openingConfiguration = {
  configuration: {
    ...composerUnlistedEffortConfiguration,
    configOptions: [],
    opening: true,
    agentChoices,
  },
  disabled: false,
} satisfies ConfigurationFixture;

const breakdown = [
  { label: 'conversation', tokens: 52_000 },
  { label: 'tools', tokens: 14_000 },
  { label: 'files', tokens: 6_000 },
  { label: 'system', tokens: 4_000 },
];

export const ContextInUse = {
  configuration: composerFastModeConfiguration(false),
  disabled: false,
  context: {
    used: 76_000,
    size: 200_000,
    breakdown,
    onCompact: choose,
    onClear: choose,
  },
} satisfies ConfigurationFixture;

export const ContextNearlyFull = {
  ...ContextInUse,
  context: { ...ContextInUse.context, used: 184_000 },
} satisfies ConfigurationFixture;

export const ContextWithoutBreakdown = {
  ...ContextInUse,
  context: { used: 120_000, size: 200_000, onClear: choose },
} satisfies ConfigurationFixture;

export const ContextAtOrange = {
  ...ContextWithoutBreakdown,
  context: { ...ContextWithoutBreakdown.context, used: 160_000 },
} satisfies ConfigurationFixture;

export const NewSessionSheet = {
  ...newSessionConfiguration,
  configuration: { ...composerFastModeConfiguration(false), agentChoices },
} satisfies ConfigurationFixture;

type EffortOption = { name: string; value: string };

function effortFixture(options: EffortOption[]): ConfigurationFixture {
  const config = NewSessionSheet.configuration;

  return {
    ...NewSessionSheet,
    configuration: {
      ...config,
      configOptions: config.configOptions.map((option) => {
        if (option.type !== 'select') return option;

        if (option.category === 'model')
          return {
            ...option,
            options: [{ value: option.currentValue, name: 'Opus 5.5' }],
          };

        if (option.category !== 'thought_level') return option;

        return {
          ...option,
          currentValue: 'high',
          options,
        };
      }),
    },
  };
}

export const ShortEffortLabels = effortFixture([
  { name: 'Low', value: 'low' },
  { name: 'Medium', value: 'medium' },
  { name: 'High', value: 'high' },
]);

export const WiderEffortLabels = effortFixture([
  { name: 'Low', value: 'low' },
  { name: 'Medium', value: 'medium' },
  { name: 'High', value: 'high' },
  { name: 'Extra high reasoning', value: 'xhigh' },
]);

export const EffortMenu = effortFixture([
  { name: 'Light reasoning', value: 'low' },
  { name: 'Medium reasoning', value: 'medium' },
  { name: 'High reasoning', value: 'high' },
  { name: 'Extra high reasoning', value: 'xhigh' },
  { name: 'Maximum reasoning', value: 'max' },
  { name: 'Extended reasoning', value: 'ultra' },
]);
