import type {
  SessionConfigOption,
  SessionConfigSelectGroup,
  SessionConfigSelectOption,
} from './set-config-option';

export const defaultModelAlias = 'default';

type SelectOption = Extract<SessionConfigOption, { type: 'select' }>;

const isConcreteModel = ({ value }: SessionConfigSelectOption): boolean =>
  value !== defaultModelAlias;

function withoutDefaultModel(
  options: SelectOption['options'],
): SelectOption['options'] {
  if (
    options.every(
      (choice): choice is SessionConfigSelectGroup => 'groupId' in choice,
    )
  ) {
    return options.map((group) => ({
      ...group,
      options: group.options.filter(isConcreteModel),
    }));
  }

  return options.filter(
    (choice): choice is SessionConfigSelectOption =>
      'value' in choice && isConcreteModel(choice),
  );
}

type ModelChoice = Pick<SessionConfigSelectOption, 'name' | 'value'> & {
  description?: SessionConfigSelectOption['description'] | null;
};

export function defaultModelTarget(
  options: readonly (ModelChoice | { options: readonly ModelChoice[] })[],
): string | undefined {
  const choices = options.flatMap((entry) =>
    'options' in entry ? entry.options : [entry],
  );

  const defaultModel = choices.find(({ value }) => value === defaultModelAlias);

  return choices.find(
    ({ value, name }) =>
      value !== defaultModelAlias && name === defaultModel?.description,
  )?.value;
}

export function foldDefaultModel(
  option: SessionConfigOption,
): SessionConfigOption {
  if (option.type !== 'select' || option.category !== 'model') return option;

  const target = defaultModelTarget(option.options);

  if (target === undefined) return option;

  return {
    ...option,
    currentValue:
      option.currentValue === defaultModelAlias ? target : option.currentValue,
    options: withoutDefaultModel(option.options),
    defaultModelValue: target,
  };
}

// Older choices can still refer to the default row folded out of an Agent's model list.
export function resolveDefaultModelValue(
  option: SessionConfigOption | undefined,
  value: string,
): string {
  return value === defaultModelAlias && option?.type === 'select'
    ? (option.defaultModelValue ?? value)
    : value;
}
