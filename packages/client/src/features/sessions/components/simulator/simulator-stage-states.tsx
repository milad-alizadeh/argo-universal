import type { SimulatorStep, SimulatorStepName } from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { formatElapsed } from '@repo/kit/format-elapsed';
import { useClock } from '@repo/kit/use-clock';
import type { ReactElement } from 'react';
import { View } from 'react-native';

export const stepLabels: Record<SimulatorStepName, string> = {
  boot: 'Booting device',
  build: 'Building native',
  metro: 'Starting Metro',
  javascript: 'Loading JavaScript',
};

// What the step was doing, for a failure's second line.
const failedWhile: Record<SimulatorStepName, string> = {
  boot: 'booting the device',
  build: 'building native',
  metro: 'starting Metro',
  javascript: 'loading JavaScript',
};

// The steps in order: done, current with its elapsed time, waiting. A cached build leaves the native build out.
export function StartupSteps({
  steps,
  now: fixedNow,
}: {
  steps: readonly SimulatorStep[];
  now?: number;
}): ReactElement {
  const now = useClock(true, fixedNow);

  return (
    <View className="gap-2" accessibilityRole="list">
      {steps.map(({ step, state, startedAt }) => (
        <View key={step} className="flex-row items-center gap-2">
          {state === 'current' ? (
            <Spinner accessibilityLabel={stepLabels[step]} />
          ) : (
            <StatusDot tone={state === 'done' ? 'success' : 'muted'} size="sm" />
          )}
          <Text
            role="secondary"
            tone={state === 'waiting' ? 'muted' : 'neutral'}
            numberOfLines={1}
          >
            {stepLabels[step]}
          </Text>
          {state === 'current' && startedAt !== null && (
            <Text role="secondary" tone="muted">
              {formatElapsed(now - startedAt)}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

// The failed step and its reason, with the Run's Terminal first and a retry after it.
export function StartupFailure({
  step,
  reason,
  runName,
  onOpenTerminal,
  onTryAgain,
}: {
  step: SimulatorStepName;
  reason: string;
  runName: string | null;
  onOpenTerminal: (runName: string) => void;
  onTryAgain: () => void;
}): ReactElement {
  return (
    <View className="items-center gap-2 px-4">
      <StatusDot tone="danger" size="sm" />
      <Text role="heading" accessibilityRole="heading" aria-level={3} numberOfLines={2}>
        {runName === null ? 'Could not start' : `${runName} stopped`}
      </Text>
      <Text role="secondary" tone="muted" numberOfLines={3}>
        {`Failed while ${failedWhile[step]}. ${reason}`}
      </Text>
      {runName !== null && (
        <Button
          label="Open Terminal"
          icon="terminal"
          variant="secondary"
          size="sm"
          onPress={() => onOpenTerminal(runName)}
        />
      )}
      <Button label="Try again" variant="text" size="sm" onPress={onTryAgain} />
    </View>
  );
}

// A development build with no Metro: the Run to Play is named, and the Workbench leads to it.
export function MetroStopped({ runName }: { runName: string }): ReactElement {
  return (
    <Text role="heading" accessibilityRole="heading" aria-level={3} tone="muted" numberOfLines={2}>
      {`${runName} is stopped`}
    </Text>
  );
}
