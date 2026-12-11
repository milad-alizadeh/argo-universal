import { isModelOption, type SessionConfigOption } from '@repo/contracts';
import type { createRejectionCounter } from '@repo/machine-log';
import type { AcpSessionLease, createAcpResponseReaders } from '../../agents';
import { readAcpConfiguration } from '../acp/acp-configuration';
import {
  closestOfferedValue,
  migratedBracketChoices,
  type ConfigReplacement,
} from './fallback';
import {
  findOption,
  hasChoice,
  isOfferedConfigChoice,
  requireOfferedChoice,
  resolveConfigChoice,
} from './offered';
import { nextChoice } from './starting-order';
import type { AgentConfigValue } from './values';

// The Agent session a choice goes to, with the readers that check its reply.
export type ConfigurationTarget = {
  lease: AcpSessionLease;
  readers: ReturnType<typeof createAcpResponseReaders>;
  rejections: ReturnType<typeof createRejectionCounter>;
};

const choiceParameters = (
  configId: string,
  value: AgentConfigValue['value'],
): AgentConfigValue & { type?: 'boolean' } => ({
  configId,
  value,
  ...(typeof value === 'boolean' && { type: 'boolean' }),
});

// The one sender of `session/set_config_option`; the Agent replies with every option it now offers.
export async function sendConfigChoice(
  target: ConfigurationTarget,
  { configId, value }: AgentConfigValue,
): Promise<SessionConfigOption[]> {
  const response = await target.lease.agent.request<unknown>(
    'session/set_config_option',
    { sessionId: target.lease.sessionId, ...choiceParameters(configId, value) },
  );

  const { configOptions } =
    target.readers['session/set_config_option'].parse(response);

  return readAcpConfiguration(configOptions, target.rejections);
}

/*
 * A choice whose option the Agent no longer offers at all is skipped: Agents offer some options only some of the
 * time, as Claude offers its Agent persona only while it finds custom agents. Of the options still offered,
 * `required` choices must name an offered value and must stick, as a Session's durable choices must; other
 * choices whose value is no longer offered are skipped, as Agent options picked before Send are.
 */
type ChoiceList = {
  options: SessionConfigOption[];
  choices: AgentConfigValue[];
  required: boolean;
};

const admits = (
  options: SessionConfigOption[],
  choice: AgentConfigValue,
  required: boolean,
): boolean => {
  if (!findOption(options, choice.configId)) return false;

  if (required) requireOfferedChoice(options, choice);

  return isOfferedConfigChoice(options, choice) && !hasChoice(options, choice);
};

function requireRestored(
  options: SessionConfigOption[],
  choice: AgentConfigValue,
): void {
  if (!hasChoice(options, choice))
    throw new Error(
      `The Agent did not restore ${choice.configId}=${String(choice.value)}`,
    );
}

async function applyChoice(
  target: ConfigurationTarget,
  list: ChoiceList,
  requested: AgentConfigValue,
): Promise<SessionConfigOption[]> {
  const choice = resolveConfigChoice(list.options, requested);

  if (!admits(list.options, choice, list.required)) return list.options;

  const options = await sendConfigChoice(target, choice);

  if (list.required) requireRestored(options, choice);

  return options;
}

// Sends each choice the Agent does not already run with, in Starting choices order: the model first.
export async function applyChoices(
  target: ConfigurationTarget,
  list: ChoiceList,
  signal: AbortSignal,
): Promise<SessionConfigOption[]> {
  let { options } = list;
  let [choice, pending] = nextChoice(list.choices, options);

  while (choice) {
    signal.throwIfAborted();
    options = await applyChoice(target, { ...list, options }, choice);
    [choice, pending] = nextChoice(pending, options);
  }

  signal.throwIfAborted();

  return options;
}

export type RestoredChoices = {
  options: SessionConfigOption[];
  replacements: ConfigReplacement[];
};

const replacementFor = (
  option: SessionConfigOption,
  previous: AgentConfigValue['value'],
  replacement: AgentConfigValue['value'],
): ConfigReplacement => ({
  configId: option.configId,
  name: option.name,
  isModel: isModelOption(option),
  previous,
  replacement,
});

async function trySendChoice(
  target: ConfigurationTarget,
  options: SessionConfigOption[],
  choice: AgentConfigValue,
): Promise<SessionConfigOption[]> {
  if (hasChoice(options, choice)) return options;

  try {
    return await sendConfigChoice(target, choice);
  } catch {
    return options;
  }
}

async function restoreOneChoice(
  target: ConfigurationTarget,
  options: SessionConfigOption[],
  requested: AgentConfigValue,
): Promise<{
  options: SessionConfigOption[];
  replacement?: ConfigReplacement;
}> {
  const option = findOption(options, requested.configId);

  if (!option) return { options };

  const resolved = resolveConfigChoice(options, requested);

  const desired = isOfferedConfigChoice(options, resolved)
    ? resolved
    : {
        configId: resolved.configId,
        value: closestOfferedValue(option, resolved.value),
      };

  const nextOptions = await trySendChoice(target, options, desired);

  const actual = findOption(nextOptions, resolved.configId)?.currentValue;

  if (actual !== undefined && actual !== resolved.value)
    return {
      options: nextOptions,
      replacement: replacementFor(option, requested.value, actual),
    };

  return { options: nextOptions };
}

type RestoreRun = {
  target: ConfigurationTarget;
  state: RestoredChoices;
  explicitIds: Set<string>;
  signal: AbortSignal;
};

async function restoreMigratedParams(
  run: RestoreRun,
  requestedValue: AgentConfigValue['value'],
): Promise<void> {
  for (const extra of migratedBracketChoices(
    run.state.options,
    requestedValue,
    run.explicitIds,
  )) {
    run.signal.throwIfAborted();
    run.explicitIds.add(extra.configId);

    const migrated = await restoreOneChoice(
      run.target,
      run.state.options,
      extra,
    );

    run.state.options = migrated.options;

    if (migrated.replacement) run.state.replacements.push(migrated.replacement);
  }
}

async function applyRestoredChoice(
  run: RestoreRun,
  choice: AgentConfigValue,
): Promise<void> {
  const { options, replacement } = await restoreOneChoice(
    run.target,
    run.state.options,
    choice,
  );

  run.state.options = options;

  if (!replacement) return;

  run.state.replacements.push(replacement);
  await restoreMigratedParams(run, choice.value);
}

/*
 * Reapplies a stored Session's choices in Starting choices order without blocking launch: an option the Agent
 * withdrew is skipped, a value no longer offered falls back to the closest offered value (same model family,
 * else the Agent's default), and any replacement is returned for the Feed Notice.
 */
export async function restoreChoices(
  target: ConfigurationTarget,
  list: Pick<ChoiceList, 'options' | 'choices'>,
  signal: AbortSignal,
): Promise<RestoredChoices> {
  const run: RestoreRun = {
    target,
    state: { options: list.options, replacements: [] },
    explicitIds: new Set(list.choices.map((choice) => choice.configId)),
    signal,
  };

  for (
    let [choice, pending] = nextChoice(list.choices, run.state.options);
    choice;
    [choice, pending] = nextChoice(pending, run.state.options)
  ) {
    signal.throwIfAborted();
    await applyRestoredChoice(run, choice);
  }

  signal.throwIfAborted();

  return run.state;
}
