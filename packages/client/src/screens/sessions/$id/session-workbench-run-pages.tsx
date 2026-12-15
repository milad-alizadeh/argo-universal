import type { ShellTerminal } from '@repo/contracts';
import { Sheet, useSheet } from '@repo/kit/primitives/overlays/sheet';
import { useState, type ReactElement } from 'react';
import { type SessionRuns, WorkbenchRuns } from '#features/sessions';
import { PhoneTerminal } from './session-phone-terminal';
import {
  runTabKey,
  shellTabKey,
  type TerminalKey,
} from './session-terminal-keys';

export const workbenchRunsKey = 'runs';

export const workbenchTerminalKey = 'terminal';

export type OpenTerminal = (key: TerminalKey) => void;

function WorkbenchRunList({
  runs,
  onOpenTerminal,
}: {
  runs: SessionRuns;
  onOpenTerminal: OpenTerminal;
}): ReactElement {
  const { push } = useSheet();

  const open = (key: TerminalKey): void => {
    onOpenTerminal(key);
    push(workbenchTerminalKey);
  };

  const openShell = ({ id }: ShellTerminal): void => open(shellTabKey(id));

  return (
    <WorkbenchRuns
      {...runs}
      onOpen={(name) => open(runTabKey(name))}
      shells={{
        rows: runs.shells ?? [],
        onOpen: openShell,
        onNew: runs.openShell ? () => runs.openShell?.(openShell) : undefined,
      }}
    />
  );
}

interface WorkbenchRunPages {
  pages: ReactElement[];
  onOpenTerminal: OpenTerminal;
}

// Both the overview and Manage Runs push the same Terminal page.
export function useWorkbenchRunPages(runs?: SessionRuns): WorkbenchRunPages {
  const [terminal, select] = useState<string | null>(null);

  const pages = runs
    ? [
        <Sheet.Screen
          key={workbenchRunsKey}
          name={workbenchRunsKey}
          title="Runs"
          keepsHeaderInset
        >
          <WorkbenchRunList runs={runs} onOpenTerminal={select} />
        </Sheet.Screen>,
        <Sheet.Screen
          key={workbenchTerminalKey}
          name={workbenchTerminalKey}
          title="Terminal"
          keepsHeaderInset
          onExit={() => select(null)}
        >
          {terminal && (
            <TerminalPage runs={runs} tabKey={terminal} select={select} />
          )}
        </Sheet.Screen>,
      ]
    : [];

  return { pages, onOpenTerminal: select };
}

function TerminalPage({
  runs,
  tabKey,
  select,
}: {
  runs: SessionRuns;
  tabKey: string;
  select: (key: string) => void;
}): ReactElement {
  const { back } = useSheet();

  return (
    <PhoneTerminal
      controls={runs}
      panels={{ select, close: back }}
      tabKey={tabKey}
    />
  );
}
