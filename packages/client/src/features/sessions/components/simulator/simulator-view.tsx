import { useFloatingHeaderHeight } from '@repo/kit/floating-header';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { MetroRunNote, ReconnectingStrip } from './simulator-notice-bar';
import { SimulatorStage } from './simulator-stage';
import { SimulatorToolbar } from './simulator-toolbar';
import type { SessionSimulator } from './simulator-types';
import { useOpenDevice } from './use-open-device';

// The Session's Simulator: the device chip and actions above one device, with who holds input.
export function SimulatorView({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const headerHeight = useFloatingHeaderHeight();
  const { onSelect, status, metroRun } = simulator;
  const { phase, selected } = status;
  const open = useOpenDevice(simulator);

  return (
    <View
      className="min-h-0 flex-1 gap-1"
      style={compact ? { marginTop: headerHeight } : undefined}
    >
      <SimulatorToolbar simulator={simulator} compact={compact} />
      {phase?.kind === 'reconnecting' && (
        <View
          className={
            compact ? undefined : 'mx-3 overflow-hidden rounded-control'
          }
        >
          <ReconnectingStrip
            deviceName={open?.name ?? 'the device'}
            attempts={phase.attempts}
            onRetry={() => selected && onSelect(selected)}
          />
        </View>
      )}
      <SimulatorStage simulator={simulator} compact={compact} />
      {status.streaming &&
        status.appRun &&
        (metroRun?.status === 'stopped' || metroRun?.status === 'crashed') && (
          <MetroRunNote
            status={metroRun.status}
            onStart={metroRun.onStart}
            onOpenTerminal={() =>
              status.appRun && simulator.onOpenTerminal(status.appRun)
            }
          />
        )}
    </View>
  );
}
