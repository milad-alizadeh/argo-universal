import { useEffect, type ReactElement } from 'react';
import { View } from 'react-native';
import { ReconnectingStrip, TakeoverBar } from './simulator-notice-bar';
import { SimulatorStage } from './simulator-stage';
import { SimulatorToolbar } from './simulator-toolbar';
import type { SessionSimulator } from './simulator-types';

// The notice under the toolbar: who holds input while the device is live, or that the link is down.
function Notice({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement | null {
  const { status, onSelect } = simulator;
  const { phase } = status;
  const open = status.devices.find(({ udid }) => udid === status.selected);

  if (phase?.kind === 'live')
    return (
      <TakeoverBar
        control={status.control}
        compact={compact}
        onTakeControl={simulator.onTakeControl}
        onHandBack={simulator.onHandBack}
      />
    );

  if (phase?.kind === 'reconnecting')
    return (
      <ReconnectingStrip
        deviceName={open?.name ?? 'the device'}
        attempts={phase.attempts}
        onRetry={() => status.selected && onSelect(status.selected)}
      />
    );

  return null;
}

// The Session's Simulator: the device chip and actions above one device, with who holds input.
export function SimulatorView({
  simulator,
  compact,
}: {
  simulator: SessionSimulator;
  compact?: boolean;
}): ReactElement {
  const { onOpen, status } = simulator;

  const empty =
    status.available && status.phase === null && status.selected === null;

  // Showing the Simulator with nothing open opens the device the Server picks.
  useEffect(() => {
    if (empty) onOpen();
  }, [empty, onOpen]);

  return (
    <View className="min-h-0 flex-1 gap-1">
      {/* The board's phone list has no device chip above it. */}
      {!(compact && status.phase?.kind === 'choose') && (
        <SimulatorToolbar simulator={simulator} compact={compact} />
      )}
      {(status.phase?.kind === 'live' ||
        status.phase?.kind === 'reconnecting') && (
        <View
          className={
            compact ? undefined : 'mx-3 overflow-hidden rounded-control'
          }
        >
          <Notice simulator={simulator} compact={compact} />
        </View>
      )}
      <SimulatorStage simulator={simulator} compact={compact} />
    </View>
  );
}
