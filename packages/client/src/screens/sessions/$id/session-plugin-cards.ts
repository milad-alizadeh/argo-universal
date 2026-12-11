import type { SessionPluginCard } from './sections/plugin-card-section';
import type { SessionItems } from './sections/session-section';
import { offeredSections } from './sections/session-sections';
import type {
  OpenSessionViewProps,
  SessionDetailViewProps,
} from './session-detail-view';

// The Workbench stacks the open Plugin cards after Argo's own, and their Inspector tabs follow (ADR-0035).
export const withPluginCards = (
  props: SessionDetailViewProps,
  pluginCards: readonly SessionPluginCard[],
  schedules?: OpenSessionViewProps['schedules'],
): SessionDetailViewProps =>
  props.state === 'open' ? { ...props, pluginCards, schedules } : props;

// A Plugin card keeps its Inspector tab while the card is open, as a Section keeps its tab while the Session offers it.
export const offeredWith =
  (
    cards: readonly SessionPluginCard[],
    followUpsAvailable = false,
    terminals?: Pick<SessionItems, 'runNames' | 'terminalIds' | 'simulator'>,
  ) =>
  (work: SessionItems): string[] =>
    offeredSections({ ...work, followUpsAvailable, ...terminals }, cards);
