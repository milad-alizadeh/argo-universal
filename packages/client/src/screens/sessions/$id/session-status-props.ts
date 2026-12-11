import { agentReportsCommand, type Plan } from '@repo/contracts';
import type { ComposerProps } from '#features/composer';
import { composerStatus, openPlan } from '#features/sessions';
import type { OpenSession } from './session-composer-props';

const writtenPlan = (plan: Plan | null): ComposerProps['writtenPlan'] =>
  plan && plan.type !== 'items' ? plan : undefined;

// What the Composer shows of the Session's state: its permission request, its Plan, and its Context and Usage controls.
export function sessionStatusProps({
  permission,
  view,
  snapshot,
  usageLimits,
  commands,
  options,
  connected,
}: OpenSession): Pick<
  ComposerProps,
  'permissionRequest' | 'writtenPlan' | 'status'
> {
  const status = composerStatus(
    openPlan(view.plan, snapshot.state === 'idle'),
    snapshot.usage ?? undefined,
    usageLimits,
  );

  const send = commands.contextCommand;

  const canSend =
    connected &&
    snapshot.state === 'idle' &&
    !commands.promptSession.isPending &&
    !commands.uploading;

  if (status?.context && canSend) {
    status.context = {
      ...status.context,
      onClear: (): void => send('clear'),
      onCompact: agentReportsCommand(options?.commands, 'compact')
        ? (): void => send('compact')
        : undefined,
    };
  }

  return {
    permissionRequest: permission,
    writtenPlan: writtenPlan(view.plan),
    status,
  };
}
