import {
  type SessionBarProps,
  type SessionPanels,
  type SessionWorkbench,
  sessionBarCards,
  type WorkbenchSection,
} from '#features/sessions';
import type { SessionInspectorContent } from '../session-inspector-content';
import { runTabKey, shellTabKey } from '../session-terminal-tabs';
import { agentsSection } from './agents-section';
import { changesSection } from './changes-section';
import {
  pluginCardKey,
  pluginCardSection,
  type SessionPluginCard,
} from './plugin-card-section';
import { runsCard, terminalSection } from './runs-section';
import { schedulesSection } from './schedules-section';
import {
  drawsCard,
  itemsOf,
  offeredKeys,
  type SectionTabHandle,
  type SessionItems,
  type SessionSection,
} from './session-section';
import { shellsSection } from './shells-section';
import {
  simulatorsCard,
  simulatorSection,
  simulatorTabKey,
} from './simulator-section';

// Argo's own Sections, in the order the Workbench stacks them by default.
const builtInSections: readonly SessionSection[] = [
  changesSection,
  agentsSection,
  shellsSection,
  schedulesSection,
];

// All a Section list needs of a Session: the Plugin cards it has open. The Sections read the rest when they draw.
type SessionCards = Pick<SessionInspectorContent, 'pluginCards'>;

const openCards = (content: SessionCards): readonly SessionPluginCard[] =>
  content.pluginCards ?? [];

// A Session's Sections: Argo's own, then one for each open Plugin card, which the Workbench stacks after them (ADR-0035).
export const sessionSections = (
  content: SessionCards,
): readonly SessionSection[] => [
  ...builtInSections,
  ...openCards(content).map(pluginCardSection),
];

/*
 * The Sections a Session offers Inspector tabs: Argo's, by what its work holds, and the Plugin cards it has open. A
 * card that closes takes its tab with it.
 */
export const offeredSections = (
  items: SessionItems,
  cards: readonly SessionPluginCard[] = [],
): string[] => [
  ...offeredKeys(builtInSections, items),
  ...(items.simulator ? [simulatorTabKey] : []),
  ...(items.runNames ?? []).map(runTabKey),
  ...(items.terminalIds ?? []).map(shellTabKey),
  ...cards.map((card) => pluginCardKey(card.pluginId, card.card.id)),
];

export const sectionOf = (
  content: Pick<SessionInspectorContent, 'pluginCards' | 'runs' | 'simulator'>,
  key: string,
): SessionSection | undefined =>
  sessionSections(content).find((section) => section.key === key) ??
  simulatorSection(content.simulator, key) ??
  terminalSection(content.runs, key);

export const sectionTab = (
  panels: SessionPanels,
  key: string,
  close = (): void => panels.close(key),
): SectionTabHandle => ({
  active: panels.state.shown === key,
  open: () => panels.select(key),
  close,
  request: () => panels.request(key),
  requested: panels.state.requests?.[key],
});

// A Section's Workbench card, or none while it has nothing to count.
const workbenchCard = (
  content: SessionInspectorContent,
  panels: SessionPanels,
  section: SessionSection,
): WorkbenchSection[] =>
  drawsCard(section, content)
    ? [
        {
          key: section.key,
          title: section.title,
          ...section.card(content, sectionTab(panels, section.key)),
        },
      ]
    : [];

// The band's Inspector button opens the tabs the Inspector last held, or the first Section the Session offers.
function openInspector(
  content: SessionInspectorContent,
  panels: SessionPanels,
): () => void {
  const [first] = offeredSections(itemsOf(content), openCards(content));

  return () => first && panels.reopen(first);
}

// Argo's cards, the Plugins' cards, then a card for each Plugin's Session bar line (#2012).
export const sessionWorkbench = (
  content: SessionInspectorContent,
  panels: SessionPanels,
  bar?: SessionBarProps,
): SessionWorkbench => ({
  sections: [
    ...sessionSections(content).flatMap((section) => [
      ...workbenchCard(content, panels, section),
      ...(section === shellsSection
        ? [
            ...runsCard(content.runs, panels),
            ...simulatorsCard(content.simulator, panels),
          ]
        : []),
    ]),
    ...sessionBarCards(bar),
  ],
  onOpenInspector: openInspector(content, panels),
});
