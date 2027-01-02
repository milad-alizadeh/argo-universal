import {
  currentConfigurationChoice,
  effortSelection,
  hasOwnControl,
  isBooleanSelect,
  type AgentServer,
  type EffortSelection,
  type SessionConfigOption,
  type SessionConfigSelectOption,
} from '@repo/contracts';
import type { ComposerConfigurationProps } from './configuration-types';

export type SelectConfiguration = Extract<
  SessionConfigOption,
  { type: 'select' }
>;

type BooleanConfiguration = Extract<SessionConfigOption, { type: 'boolean' }>;

export type SwitchConfiguration = BooleanConfiguration | SelectConfiguration;

type ConfigurationValues = Pick<ComposerConfigurationProps, 'configOptions'>;

export function switches(
  configuration: ConfigurationValues,
): SwitchConfiguration[] {
  return configuration.configOptions.filter(
    (option): option is SwitchConfiguration =>
      option.type === 'boolean' || isBooleanSelect(option),
  );
}

export const isSwitchEnabled = (option: SwitchConfiguration): boolean =>
  option.type === 'boolean'
    ? option.currentValue
    : option.currentValue === 'true';

export const switchOptionValue = (
  option: SwitchConfiguration,
  checked: boolean,
): string | boolean => (option.type === 'boolean' ? checked : String(checked));

export function selection(
  configuration: ConfigurationValues,
  category: string,
): SelectConfiguration | undefined {
  return configuration.configOptions.find(
    (option): option is SelectConfiguration =>
      option.type === 'select' && option.category === category,
  );
}

export function otherSelections(
  configuration: ConfigurationValues,
): SelectConfiguration[] {
  return configuration.configOptions
    .filter((option): option is SelectConfiguration => option.type === 'select')
    .filter((option) => !hasOwnControl(option) && !isBooleanSelect(option));
}

export const currentEffort = (
  configuration: ConfigurationValues,
): EffortSelection => effortSelection(configuration.configOptions);

/*
 * Whether the Agent's settings are still on their way: a chosen Agent that has sent nothing. The picker draws
 * its rows as bars while this holds, and the Agent list keeps the reader until it lifts.
 */
export function loadingConfiguration(
  configuration: ComposerConfigurationProps,
): boolean {
  return !!configuration.opening && !configuration.configOptions.length;
}

// The Agent's name; without an installed Agent, the fallback a surface shows instead.
export function agentName(agent?: AgentServer, fallback = ''): string {
  return agent ? agent.name : fallback;
}

export function modelName(choice?: SessionConfigSelectOption): string {
  if (!choice) return '';

  return shortModelName(choice) ?? configurationLabel(choice.name);
}

export function configurationLabel(name: string): string {
  const trimmed = name.trimEnd();
  const suffix = '(recommended)';

  return trimmed.toLowerCase().endsWith(suffix)
    ? trimmed.slice(0, -suffix.length).trimEnd()
    : name;
}

export function selectedChoice(
  configuration: ConfigurationValues,
  category: string,
): SessionConfigSelectOption | undefined {
  return currentConfigurationChoice(selection(configuration, category));
}

export function choiceMetadata(
  choice: SessionConfigSelectOption,
):
  | NonNullable<NonNullable<SessionConfigSelectOption['_meta']>['argo']>
  | undefined {
  return choice._meta?.argo;
}

export function isDangerous(choice?: SessionConfigSelectOption): boolean {
  return choice ? choiceMetadata(choice)?.tone === 'dangerous' : false;
}

function shortModelName(choice: SessionConfigSelectOption): string | undefined {
  return choiceMetadata(choice)?.shortName;
}

// A new worktree's trigger names the branch it starts from, once that branch is known.
export function newWorktreeLabel(
  checkout: ComposerConfigurationProps['checkout'],
): string {
  return checkout.branch
    ? `New worktree from ${checkout.branch}`
    : 'New worktree';
}

export function checkoutName(
  checkout: ComposerConfigurationProps['checkout'],
): string {
  if (!checkout.newWorktree) return 'Local';

  return checkoutBasename(checkout.path) || checkout.branch.toLowerCase();
}

function checkoutBasename(path?: string): string | undefined {
  return path?.split(/[\\/]/).findLast((part) => part !== '');
}

export function isFastMode(option: SessionConfigOption): boolean {
  return option.configId === 'fast' || option.configId === 'fast-mode';
}

// The icon of an Agent's own option that Argo recognises: its speed, whether it comes as a switch or as choices.
export const optionIcon = (
  option: SessionConfigOption,
): 'fast-mode' | undefined => (isFastMode(option) ? 'fast-mode' : undefined);
