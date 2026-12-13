import type { AgentServer, SessionHandoffInput } from '@repo/contracts';
import { errorToast } from '@repo/kit/error-toast';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import { useMutation, useQueries } from '@tanstack/react-query';
import {
  type Dispatch,
  type ReactElement,
  type SetStateAction,
  useCallback,
  useMemo,
  useState,
} from 'react';
import {
  loadedAgents,
  useInstalledAgents,
  useUsageLimits,
} from '#features/agents';
import { useTRPC } from '#features/connection';
import type { LimitReachedNoticeProps } from '#features/feed';
import {
  agentStanding,
  canTakeHandoff,
  HandoffDialog,
  handoffHandover,
  type HandoffAgent,
  initialHandoffAgent,
  isTurnActive,
  type SessionMenu,
} from '#features/sessions';
import { sessionHref } from '#lib/product/navigation/navigation';
import { useNavigateFromShown } from '#lib/product/navigation/use-navigate-from-shown';
import { useServerScope } from '#lib/product/server-scope';
import type { SessionDetailViewProps } from './session-detail-view';

type OpenProps = Extract<SessionDetailViewProps, { state: 'open' }>;

export interface SessionHandoff {
  // The Session menu's Handoff…, which opens the dialog.
  menu: NonNullable<SessionMenu['handoff']>;
  // The page with Handoff in the Composer's Usage detail, and the Feed's Notice while the Agent is out of credit.
  decorate: (props: SessionDetailViewProps) => SessionDetailViewProps;
  dialog: ReactElement;
}

type DialogState = { open: boolean; asked?: string; picked?: string };

/*
 * Each Installed Agent with what is left of its plan, read from the same cache the Composer's Usage follows. The
 * other Agents are read only once the dialog opens or the Session's own Agent is spent, so an ordinary page reads
 * no usage beyond its own.
 */
function useHandoffAgents(
  current: string | undefined,
  dialogOpen: boolean,
): HandoffAgent[] {
  const trpc = useTRPC();
  const agents = loadedAgents(useInstalledAgents());
  // Follows the Session's own Agent, so the Feed's Notice goes when its limit resets.
  const own = useUsageLimits(current ? { agent: current } : undefined);
  const others = dialogOpen || agentStanding(own.limits, own.now).exhausted;

  const reads = useQueries({
    queries: agents.map(({ id }) => ({
      ...trpc.agents.usageLimits.queryOptions({ agent: id }),
      enabled: others || id === current,
    })),
  });

  return agents.map(({ id, name, icon }, index) => ({
    id,
    name,
    icon,
    current: id === current,
    standing: agentStanding(reads[index]?.data?.limits ?? [], own.now),
  }));
}

const sessionAgent = (
  props: SessionDetailViewProps,
): AgentServer | undefined =>
  props.state === 'open' ? props.composer.configuration?.agent : undefined;

/*
 * Handoff… from the Session menu, the Composer's Usage detail and the Feed's limit Notice opens one dialog. The
 * Session's own Agent writes a summary when it can run a Turn; when its limit is spent, Argo hands over a transcript
 * of the whole Session, and the dialog says what that costs.
 */
export function useSessionHandoff(
  sessionId: string,
  props: SessionDetailViewProps,
): SessionHandoff {
  const source = sessionAgent(props);
  const [state, setState] = useState<DialogState>({ open: false });
  const agents = useHandoffAgents(source?.id, state.open);
  const dialog = useHandoffDialog(sessionId, agents, [state, setState]);
  const limitReached = limitNotice(dialog.own, agents, dialog.open);

  // The page props are drawn afresh each time, so their decoration is too.
  const decorate = (page: SessionDetailViewProps): SessionDetailViewProps =>
    withHandoff(page, dialog.open, limitReached);

  return {
    menu: dialog.menu,
    decorate,
    dialog: (
      <HandoffDialog
        {...dialog.props}
        agents={agents}
        turnRunning={turnRunning(props)}
        source={{
          name: source?.name ?? 'This Agent',
          standing: dialog.own?.standing ?? notSpent,
        }}
      />
    ),
  };
}

const notSpent = { exhausted: false };

type HandoffDialogState = {
  own: HandoffAgent | undefined;
  open: (asked?: string) => void;
  menu: SessionHandoff['menu'];
  props: Pick<
    React.ComponentProps<typeof HandoffDialog>,
    'open' | 'selected' | 'pending' | 'onSelect' | 'onHandoff' | 'onClose'
  >;
};

// A summary Turn would wait behind a running one, so the dialog holds Handoff until the Turn ends.
const turnRunning = (props: SessionDetailViewProps): boolean =>
  props.state === 'open' &&
  props.header.menu !== undefined &&
  isTurnActive(props.header.menu.status);

// Which Agent is chosen, and the Handoff it starts: a summary while the Session's own Agent has credit.
function useHandoffDialog(
  sessionId: string,
  agents: readonly HandoffAgent[],
  [state, setState]: [DialogState, Dispatch<SetStateAction<DialogState>>],
): HandoffDialogState {
  const close = useCallback((): void => setState({ open: false }), [setState]);
  const mutation = useHandoffMutation(close);
  const own = agents.find(({ current }) => current);
  const selected = state.picked ?? initialHandoffAgent(agents, state.asked);

  const open = useCallback(
    (asked?: string): void => setState({ open: true, asked }),
    [setState],
  );

  const menu = useMemo(
    () => ({ pending: mutation.isPending, onPress: (): void => open() }),
    [mutation.isPending, open],
  );

  const onHandoff = (): void => {
    if (selected)
      mutation.mutate({
        sessionId,
        agent: selected,
        handover: handoffHandover(own?.standing ?? notSpent),
      });
  };

  return {
    own,
    open,
    menu,
    props: {
      open: state.open,
      selected,
      pending: mutation.isPending,
      onSelect: (picked): void => setState((now) => ({ ...now, picked })),
      onHandoff,
      onClose: close,
    },
  };
}

type HandoffMutation = {
  mutate: (input: SessionHandoffInput) => void;
  isPending: boolean;
};

function useHandoffMutation(closed: () => void): HandoffMutation {
  const trpc = useTRPC();
  const navigate = useNavigateFromShown();
  const { id: serverId } = useServerScope();

  const { mutate, isPending } = useMutation(
    trpc.session.handoff.mutationOptions({
      onSuccess: (next) => {
        closed();
        navigate(sessionHref(next.sessionId, serverId));
      },
      onError: (error) => {
        const toast = errorToast('Handoff failed', error);

        if (toast) showToast({ ...toast, tone: 'danger' });
      },
    }),
  );

  return { mutate, isPending };
}

// The Feed's Notice while the Session's Agent is out of credit, offering the first other Agent with credit.
function limitNotice(
  own: HandoffAgent | undefined,
  agents: readonly HandoffAgent[],
  onHandoff: (agent?: string) => void,
): LimitReachedNoticeProps | undefined {
  if (!own?.standing.exhausted) return undefined;

  const suggested = agents.find(
    (agent) => !agent.current && canTakeHandoff(agent),
  );

  return {
    agentName: own.name,
    limitLabel: own.standing.limitLabel,
    resets: own.standing.resets,
    suggested: suggested && { id: suggested.id, name: suggested.name },
    onHandoff,
  };
}

function withHandoff(
  page: SessionDetailViewProps,
  open: (agent?: string) => void,
  limitReached: LimitReachedNoticeProps | undefined,
): SessionDetailViewProps {
  if (page.state !== 'open' || page.archived) return page;

  return {
    ...page,
    composer: withUsageHandoff(page.composer, () => open()),
    feed: { ...page.feed, limitReached },
  };
}

function withUsageHandoff(
  composer: OpenProps['composer'],
  onHandoff: () => void,
): OpenProps['composer'] {
  const usage = composer.status?.usage;

  if (!usage || !composer.status) return composer;

  return {
    ...composer,
    status: { ...composer.status, usage: { ...usage, onHandoff } },
  };
}
