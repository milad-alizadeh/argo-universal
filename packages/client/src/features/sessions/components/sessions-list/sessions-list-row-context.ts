import type { AgentServer } from '@repo/contracts';
import { millisecondsPerMinute } from '@repo/kit/format-elapsed';
import { useClock } from '@repo/kit/use-clock';
import { useMemo } from 'react';
import type { SessionsListEntry } from '../sessions-list-entries';
import { sessionAge } from './session-age';
import type {
  SessionsListPlugins,
  SessionsListProps,
} from './sessions-list-props';
import type { SessionListRowProps } from './sessions-list-rows';

export interface SessionRowContext {
  agentLogos: Map<string, string>;
  selectedSessionId?: string;
  logoMotion?: SessionsListProps['logoMotion'];
  // The time each row's age counts to.
  ageFrom: number;
  // Rows that mount while the list reorders fade in.
  animating: boolean;
  // Projects whose rows are fading out.
  closing: ReadonlySet<string>;
  plugins?: SessionsListPlugins;
  onSelect: (id: string) => void;
  onRename?: (id: string) => void;
  onArchive?: (id: string) => void;
  onUnarchive?: (id: string) => void;
}

function useAgentLogos(agents: AgentServer[]): Map<string, string> {
  return useMemo(
    () => new Map(agents.map((agent) => [agent.id, agent.icon ?? ''])),
    [agents],
  );
}

type RowInputs = Omit<SessionRowContext, 'animating' | 'closing'>;

type RowActions = Pick<
  SessionRowContext,
  'onSelect' | 'onRename' | 'onArchive' | 'onUnarchive'
>;

const rowActions = ({
  onSelect,
  onRename,
  onArchive,
  onUnarchive,
}: RowActions): RowActions => ({
  onSelect,
  onRename,
  onArchive,
  onUnarchive,
});

function useRowActions(props: SessionsListProps): RowActions {
  const { onSelect, onRename, onArchive, onUnarchive } = props;

  return useMemo(
    () => rowActions({ onSelect, onRename, onArchive, onUnarchive }),
    [onSelect, onRename, onArchive, onUnarchive],
  );
}

// The time each row's age counts to; ages display whole minutes (`now`, `1m`, `1h`), so ticking once a minute avoids 60x idle re-renders.
function useRowAge(): Pick<SessionRowContext, 'ageFrom'> {
  const ageFrom = useClock(true, undefined, millisecondsPerMinute);

  return useMemo(() => ({ ageFrom }), [ageFrom]);
}

// What every row draws from the list's props: the Agents, the open Session and the Plugins' content.
export interface ListRowData {
  agents: AgentServer[];
  selectedSessionId?: string;
  logoMotion?: SessionsListProps['logoMotion'];
  plugins?: SessionsListPlugins;
}

// One memo for the list's redraws and the rows' context, so a change to any of these redraws the rows once.
export function useListRowData(props: SessionsListProps): ListRowData {
  const { agents, selectedSessionId, plugins, logoMotion } = props;

  return useMemo(
    () => ({ agents, selectedSessionId, plugins, logoMotion }),
    [agents, selectedSessionId, plugins, logoMotion],
  );
}

type RowData = Pick<
  RowInputs,
  'agentLogos' | 'selectedSessionId' | 'plugins' | 'logoMotion'
>;

const rowData = (
  { agents: _agents, ...drawing }: ListRowData,
  agentLogos: Map<string, string>,
): RowData => ({ ...drawing, agentLogos });

function useRowData(data: ListRowData): RowData {
  const agentLogos = useAgentLogos(data.agents);

  return useMemo(() => rowData(data, agentLogos), [data, agentLogos]);
}

function useRowInputs(
  props: SessionsListProps,
  listData: ListRowData,
): RowInputs {
  const data = useRowData(listData);
  const age = useRowAge();
  const actions = useRowActions(props);

  return useMemo(() => ({ ...data, ...age, ...actions }), [data, age, actions]);
}

export function useSessionRowContext(
  props: SessionsListProps,
  listData: ListRowData,
  motion: Pick<SessionRowContext, 'animating' | 'closing'>,
): SessionRowContext {
  const inputs = useRowInputs(props, listData);
  const { animating, closing } = motion;

  return useMemo(
    () => ({ ...inputs, animating, closing }),
    [inputs, animating, closing],
  );
}

function rowMotion(
  projectId: string,
  context: SessionRowContext,
): Pick<SessionListRowProps, 'animate' | 'closing'> {
  return {
    animate: context.animating,
    closing: context.closing.has(`project:${projectId}`),
  };
}

// What the Plugins add to one row, and the page its items open.
function rowPlugins(
  sessionId: string,
  plugins: SessionsListPlugins | undefined,
): Pick<SessionListRowProps, 'plugins' | 'onOpenPluginPage'> {
  if (!plugins) return {};

  return {
    plugins: plugins.rows.get(sessionId),
    onOpenPluginPage: plugins.openPage,
  };
}

export function sessionRowProps(
  item: Extract<SessionsListEntry, { kind: 'session' }>,
  context: SessionRowContext,
): SessionListRowProps {
  return {
    session: item.session,
    logo: context.agentLogos.get(item.session.agent) ?? '',
    selected: context.selectedSessionId === item.id,
    age: sessionAge(item.session, context.ageFrom),
    logoMotion: context.logoMotion,
    ...rowPlugins(item.session.sessionId, context.plugins),
    ...rowMotion(item.session.projectId, context),
    ...rowActions(context),
  };
}
