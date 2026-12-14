import type {
  SimulatorDevice,
  SimulatorPhase,
  SimulatorStep,
  SimulatorStepName,
} from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import { StatusDot } from '@repo/kit/primitives/status/status-dot';
import type { ReactElement, ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

const stepLabels: Record<SimulatorStepName, string> = {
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
} as const;

// Below the Inspector's own heading.
const headingLevel = 3;

function OnDark({
  ink = 'strong',
  heading,
  lines,
  children,
}: {
  ink?: keyof typeof inks;
  heading?: boolean;
  lines?: number;
  children: ReactNode;
}): ReactElement {
  return (
    <Text
      accessibilityRole={heading ? 'header' : undefined}
      aria-level={heading ? headingLevel : undefined}
      numberOfLines={lines}
      className={`shrink text-center text-secondary ${heading ? 'font-semibold' : ''} ${inks[ink]}`}
    >
      {children}
    </Text>
  );
}

export function StartupStatus({
  steps,
}: {
  steps: readonly SimulatorStep[];
}): ReactElement {
  const current = steps.find(({ state }) => state === 'current');
  const label = current ? stepLabels[current.step] : 'Starting Simulator';

  return (
    <View
      className="flex-row items-center gap-2"
      accessibilityLiveRegion="polite"
    >
      <Spinner accessibilityLabel={label} />
      <OnDark>{label}</OnDark>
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
    <View className="w-full items-center gap-2 px-4">
      <StatusDot tone="danger" size="sm" />
      <OnDark heading>
        {runName === null ? 'Could not start' : `${runName} stopped`}
      </OnDark>
      <OnDark ink="quiet" lines={3}>
        {runName === null
          ? reason
          : `Failed while ${failedWhile[step]}. ${reason}`}
      </OnDark>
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

// Nothing is open and this Checkout holds no device, so a device is lent only when the person asks (ADR-0074).
export function NotStarted({ onStart }: { onStart: () => void }): ReactElement {
  return (
    <View className="items-center px-4">
      <Button label="Start Simulator" size="sm" onPress={onStart} />
    </View>
  );
}

const inUseLine = ({ name, use }: SimulatorDevice): string | null => {
  if (use?.kind === 'outside') return `${name} · booted outside Argo`;

  if (use?.kind === 'leased' && !use.current)
    return [use.session ?? use.checkout, use.project]
      .filter(Boolean)
      .join(' · ');

  return null;
};

const clockTime = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/*
 * The Mac is at its cap of Simulators in use, so the lease waits for one to end. Who holds each is named, and a Simulator
 * booted outside Argo is one only the person can shut down, from the More menu (ADR-0074).
 */
export function WaitingForSimulator({
  held,
  cap,
  refusedAt,
  devices,
}: Omit<Extract<SimulatorPhase, { kind: 'waiting' }>, 'kind'> & {
  devices: readonly SimulatorDevice[];
}): ReactElement {
  const inUse = devices
    .filter(({ booted }) => booted)
    .flatMap((device) => {
      const line = inUseLine(device);

      return line === null ? [] : [{ udid: device.udid, line }];
    });

  const outside = devices.some(({ use }) => use?.kind === 'outside');

  return (
    <View
      className="w-full items-center gap-2 px-4"
      accessibilityLiveRegion="polite"
    >
      <Spinner accessibilityLabel="Waiting for a free Simulator" />
      <OnDark heading>Waiting for a free Simulator</OnDark>
      <OnDark ink="quiet">
        {`This Mac allows ${cap} Simulators at once and has ${held} in use.`}
      </OnDark>
      {inUse.length > 0 && (
        <View accessibilityRole="list" className="w-full items-center gap-1">
          {inUse.map(({ udid, line }) => (
            <OnDark key={udid} ink="quiet" lines={1}>
              {line}
            </OnDark>
          ))}
        </View>
      )}
      <OnDark ink="quiet">
        {outside
          ? `Shut one down from More to make room, or wait until ${clockTime(refusedAt)}.`
          : `Waits until ${clockTime(refusedAt)} for a Session or Run to end.`}
      </OnDark>
    </View>
  );
}

// A development build with no Metro: the Run to Play is named, and the Workbench leads to it.
export function MetroStopped({
  runName,
  onPlay,
}: {
  runName: string;
  onPlay?: () => void;
}): ReactElement {
  if (onPlay)
    return (
      <View className="items-center gap-3 px-4">
        <OnDark heading>{runName}</OnDark>
        <Button label="Run" size="sm" onPress={onPlay} />
      </View>
    );

  return (
    <OnDark ink="quiet" heading>
      {`${runName} is stopped`}
    </OnDark>
  );
}
