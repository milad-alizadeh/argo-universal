import type { RunConfigurationRow, ShellTerminal } from '@repo/contracts';
import type { ReactElement } from 'react';
import {
  RunInspector,
  type SessionRuns,
  ShellTerminalInspector,
} from '#features/sessions';
import {
  isRunKey,
  isShellKey,
  runTabKey,
  shellTabKey,
  terminalTarget,
  type TerminalKey,
} from './session-terminal-keys';

export {
  runTabKey,
  shellTabKey,
  terminalTarget,
  type TerminalKey,
  type TerminalTarget,
} from './session-terminal-keys';

type TerminalTab =
  | { key: string; title: string; kind: 'run'; run: RunConfigurationRow }
  | { key: string; title: string; kind: 'shell'; shell: ShellTerminal };

export const runTerminalTab = (run: RunConfigurationRow): TerminalTab => ({
  key: runTabKey(run.name),
  title: run.name,
  kind: 'run',
  run,
});

const shellTerminalTab = (shell: ShellTerminal): TerminalTab => ({
  key: shellTabKey(shell.id),
  title: shell.name,
  kind: 'shell',
  shell,
});

export function terminalTabOf(
  controls: SessionRuns | undefined,
  key: string,
): TerminalTab | undefined {
  if (!isRunKey(key) && !isShellKey(key)) return undefined;

  const target = terminalTarget(key);

  if ('name' in target) {
    const run = controls?.runs.find(({ name }) => name === target.name);

    return run && runTerminalTab(run);
  }

  const shell = controls?.shells?.find(({ id }) => id === target.shellId);

  return shell && shellTerminalTab(shell);
}

// Closing a Run's tab hides its Terminal. Closing a shell Terminal also ends the shell.
export function endTerminalTab(
  controls: SessionRuns | undefined,
  tab: TerminalTab | undefined,
): void {
  if (tab?.kind === 'shell') controls?.closeShell?.(tab.shell.id);
}

type TerminalTabBodyProps = {
  tab: TerminalTab;
  controls: SessionRuns;
  visible?: boolean;
  compact?: boolean;
  picker?: ReactElement;
  onClose?: () => void;
};

export function TerminalTabBody({
  tab,
  controls,
  visible,
  compact,
  picker,
  onClose,
}: TerminalTabBodyProps): ReactElement {
  if (tab.kind === 'run')
    return (
      <RunInspector run={tab.run} {...{ controls, visible, compact, picker }} />
    );

  return (
    <ShellTerminalInspector
      shell={tab.shell}
      picker={picker}
      onClose={onClose ?? (() => {})}
    >
      {controls.renderShell?.(tab.shell, visible === true, compact)}
    </ShellTerminalInspector>
  );
}
