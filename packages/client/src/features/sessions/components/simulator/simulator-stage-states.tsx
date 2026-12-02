import type { SimulatorStep, SimulatorStepName } from '@repo/contracts';
import { formatElapsed } from '@repo/kit/format-elapsed';
import { Button } from '@repo/kit/primitives/actions/button';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import { useClock } from '@repo/kit/use-clock';
import type { ReactElement, ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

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

// The device's screen is dark in both appearances, so its text is light in both.
const inks = {
  strong: 'text-ink-on-dark',
  quiet: 'text-ink-on-dark/70',
  faint: 'text-ink-on-dark/50',
} as const;

// Below the Inspector's own heading.
const headingLevel = 3;

function OnDark({
  ink = 'strong',
  heading,
  children,
}: {
  ink?: keyof typeof inks;
  heading?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      aria-level={heading ? headingLevel : undefined}
      className={`text-center text-secondary ${heading ? 'font-semibold' : ''} ${inks[ink]}`}
    >
      {children}
    </Text>
  );
}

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
            <StatusDot
              tone={state === 'done' ? 'success' : 'muted'}
              size="sm"
            />
          )}
          <OnDark ink={state === 'waiting' ? 'faint' : 'strong'}>
            {stepLabels[step]}
          </OnDark>
          {state === 'current' && startedAt !== null && (
            <OnDark ink="quiet">{formatElapsed(now - startedAt)}</OnDark>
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
      <OnDark heading>
        {runName === null ? 'Could not start' : `${runName} stopped`}
      </OnDark>
      <OnDark ink="quiet">{`Failed while ${failedWhile[step]}. ${reason}`}</OnDark>
      {runName !== null && (
        <View className="my-1 flex-row">
          <Button
            label="Open Terminal"
            icon="terminal"
            variant="secondary"
            size="sm"
            onPress={() => onOpenTerminal(runName)}
          />
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={onTryAgain}
        className="px-3 py-2"
      >
        <OnDark ink="quiet">Try again</OnDark>
      </Pressable>
    </View>
  );
}

// A development build with no Metro: the Run to Play is named, and the Workbench leads to it.
export function MetroStopped({ runName }: { runName: string }): ReactElement {
  return (
    <OnDark ink="quiet" heading>
      {`${runName} is stopped`}
    </OnDark>
  );
}
