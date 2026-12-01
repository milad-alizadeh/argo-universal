import type { ShellTerminal } from '@repo/contracts';
import { Sheet } from '@repo/kit/primitives/overlays/sheet';
import type { ReactElement } from 'react';
import { type SessionRuns, WorkbenchRuns } from '#features/sessions';
import {
  runTabKey,
  shellTabKey,
  type TerminalKey,
} from './session-terminal-keys';

export const workbenchRunsKey = 'runs';

// A Terminal opens full screen, in the Feed's place.
export type OpenTerminal = (key: TerminalKey) => void;

export function WorkbenchRunList({
  runs,
  onOpenTerminal,
}: {
  runs: SessionRuns;
  onOpenTerminal: OpenTerminal;
}): ReactElement {
  const openShell = ({ id }: ShellTerminal): void =>
    onOpenTerminal(shellTabKey(id));

  return (
    <WorkbenchRuns
      {...runs}
      compact
      onOpen={(name) => onOpenTerminal(runTabKey(name))}
      shells={{
        rows: runs.shells ?? [],
        onOpen: openShell,
        onNew: runs.openShell ? () => runs.openShell?.(openShell) : undefined,
      }}
    />
  );
}

// The page that starts and stops the Runs and opens a Terminal, behind the Runs section's rows.
export function workbenchRunsPage(
  runs: SessionRuns | undefined,
  onOpenTerminal: OpenTerminal,
): ReactElement[] {
  if (!runs) return [];

  return [
    <Sheet.Screen
      key={workbenchRunsKey}
      name={workbenchRunsKey}
      title="Runs"
      keepsHeaderInset
    >
      <WorkbenchRunList runs={runs} onOpenTerminal={onOpenTerminal} />
    </Sheet.Screen>,
  ];
}
