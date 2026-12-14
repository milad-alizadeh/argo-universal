import type { AutoCompactSetting } from '@repo/contracts';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type { ReactElement } from 'react';
import { compactNumber } from '#features/composer';

export const autoCompactFooter =
  'Sessions compact once their context reaches this many tokens, on every Agent. An Agent that takes the count itself compacts inside a Turn; the rest compact when the Turn ends.';

type PickerOption = { value: string; label: string };

// Counts the person picks from; a count stored another way keeps its own row.
export const autoCompactCounts: readonly { tokens: number }[] = [
  { tokens: 50_000 },
  { tokens: 100_000 },
  { tokens: 150_000 },
  { tokens: 200_000 },
  { tokens: 300_000 },
  { tokens: 500_000 },
];

const agentDefaultKey = 'default';

const keyOf = ({ tokens }: AutoCompactSetting): string =>
  tokens === null ? agentDefaultKey : String(tokens);

const settingOf = (key: string): AutoCompactSetting => ({
  tokens: key === agentDefaultKey ? null : Number(key),
});

const countOption = (tokens: number): PickerOption => ({
  value: String(tokens),
  label: `${compactNumber(tokens)} tokens`,
});

function pickerOptions(setting: AutoCompactSetting): PickerOption[] {
  const counts = autoCompactCounts.map(({ tokens }) => tokens);

  if (setting.tokens !== null && !counts.includes(setting.tokens))
    counts.push(setting.tokens);

  return [
    { value: agentDefaultKey, label: 'Agent default' },
    ...counts.sort((a, b) => a - b).map(countOption),
  ];
}

export type AutoCompactRowProps = {
  setting: AutoCompactSetting;
  onChange: (setting: AutoCompactSetting) => void;
};

// The context token count at which Sessions compact on their own (ADR-0081).
export const autoCompactRow = ({
  setting,
  onChange,
}: AutoCompactRowProps): ReactElement => (
  <FieldGroup.Picker
    title="Auto-compact"
    presentation="menu"
    value={keyOf(setting)}
    options={pickerOptions(setting)}
    onValueChange={(key) => onChange(settingOf(key))}
  />
);
