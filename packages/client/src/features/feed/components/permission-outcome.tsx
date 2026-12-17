import type {
  PermissionOutcome as Outcome,
  PermissionOptionKind,
} from '@repo/contracts';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text, type TextRole } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { View } from 'react-native';

export interface PermissionOutcomeProps {
  outcome: Outcome;
  // The text role of the words around it; a command box sets its own.
  role?: TextRole;
}

// The kind of option the user chose.
export const chosenPermissionKind = (
  outcome: Outcome | undefined,
): PermissionOptionKind | undefined =>
  outcome?.outcome === 'selected' ? outcome.kind : undefined;

const chosenName = (outcome: Outcome): string | undefined =>
  outcome.outcome === 'selected' ? outcome.name : undefined;

const chosenLabel = (name: string | undefined): string | undefined =>
  name && `You chose ${name}`;

const outcomeLabels: Record<
  PermissionOptionKind,
  (name: string | undefined) => string | undefined
> = {
  allow_once: () => 'You allowed this once',
  allow_always: chosenLabel,
  reject_once: () => 'You denied',
  reject_always: chosenLabel,
};

const allowedKinds = new Set<PermissionOptionKind>([
  'allow_once',
  'allow_always',
]);

interface OutcomeRowProps {
  kind: PermissionOptionKind;
  label: string;
  role?: TextRole;
}

function OutcomeIcon({
  kind,
}: Pick<OutcomeRowProps, 'kind'>): React.JSX.Element {
  return (
    <View className="h-6 shrink-0 justify-center wide-type:h-5">
      <Icon
        name={allowedKinds.has(kind) ? 'check' : 'close'}
        className="text-muted-foreground"
      />
    </View>
  );
}

function OutcomeRow({
  kind,
  label,
  role = 'body',
}: OutcomeRowProps): React.JSX.Element {
  return (
    <View className="flex-row items-start gap-1.5">
      <OutcomeIcon kind={kind} />
      <Text role={role} className="min-w-0 flex-1 text-muted-foreground">
        {label}
      </Text>
    </View>
  );
}

export function PermissionOutcome({
  outcome,
  role,
}: PermissionOutcomeProps): React.JSX.Element | null {
  const kind = chosenPermissionKind(outcome);

  if (!kind) return null;
  const label = outcomeLabels[kind](chosenName(outcome));

  if (!label) return null;

  return <OutcomeRow kind={kind} label={label} role={role} />;
}
