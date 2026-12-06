import {
  type DeclaredItemOf,
  sessionWorkbenchSlot,
} from '@repo/contracts/plugins/declared-slots';
import type { ReactNode } from 'react';
import {
  type PageOpening,
  PluginPageFollow,
  useDeclaredItems,
} from '#features/plugins';
import type { SessionPanels } from '#features/sessions';
import { useSlotVisibility } from '#features/settings';
import { useFrameSessionMemory } from '#lib/product/frame-session-memory';
import { PluginCardPage, PluginTabPage } from './plugin-card-pages';
import {
  pluginCardKey,
  type SessionPluginCard,
} from './sections/plugin-card-section';
import type { ToggleWorkbenchCard } from './use-plugin-header-actions';
import { useWorkbenchCardPages } from './use-workbench-card-pages';

type DeclaredCard = DeclaredItemOf<typeof sessionWorkbenchSlot>;

// Whether a Plugin's card has something to show for this Session.
type CardFilled = (pluginId: string, cardId: string) => boolean;

// The Session's Plugin cards, and what a header action does to one.
export interface WorkbenchCards {
  // The cards the Session has open, in Slot order, each with the Plugin's pages inside it.
  open: readonly SessionPluginCard[];
  // A card with nothing to show has no header action either.
  filled: CardFilled;
  // Toggles a card in the Workbench column, where there is one.
  toggle: ToggleWorkbenchCard;
  // Live Loader subscriptions for the Session's cards.
  follows: ReactNode;
}

// A closed card is held by the key its Section draws under, so the two can never drift apart.
const keyOf = ({ pluginId, item }: DeclaredCard): string =>
  pluginCardKey(pluginId, item.id);

const without = (keys: readonly string[], key: string): string[] =>
  keys.filter((closed) => closed !== key);

const toggled = (keys: readonly string[], key: string): string[] =>
  keys.includes(key) ? without(keys, key) : [...keys, key];

// The Session a card draws for, and its Project once the Session's Feed has said which it is.
export type CardSession = { sessionId: string; projectId?: string };

/*
 * The Plugin cards a Session draws: every card the enabled Plugins declare and this Device shows, once its page
 * answers with something, less the ones the user has closed. Each card's page is drawn from the moment the Session's
 * Project is known, through the Loader cache, and a page that answers nothing, or has not answered yet, has no
 * card, no Inspector tab and no header action (ADR-0035, ADR-0050).
 */
export function useWorkbenchCards(
  session: CardSession,
  closeTab?: (key: string) => void,
): WorkbenchCards {
  const declared = useDeclaredWorkbenchCards();

  const [closed, setClosed] = useFrameSessionMemory(
    'closedCards',
    session.sessionId,
  );

  const openings = cardOpenings(session, declared);
  const { filled, live } = useWorkbenchCardPages(openings, closeTab);

  const open = openings.flatMap(({ key, opening, card }) =>
    filled.includes(key) && !closed.includes(key)
      ? [drawnCard(card, opening)]
      : [],
  );

  return {
    open,
    filled: (pluginId, cardId) =>
      filled.includes(pluginCardKey(pluginId, cardId)),
    toggle: (pluginId, cardId) => {
      const key = pluginCardKey(pluginId, cardId);

      // A card the user closes takes its Inspector tab for good, so opening it again does not bring the Inspector back.
      if (!closed.includes(key)) closeTab?.(key);

      setClosed((keys) => toggled(keys, key));
    },
    follows: live.map((opening) => (
      <PluginPageFollow key={JSON.stringify(opening)} opening={opening} />
    )),
  };
}

type CardPageOpening = PageOpening & { sessionId: string; projectId: string };

interface OpenedCard {
  key: string;
  opening: CardPageOpening;
  card: DeclaredCard;
}

function cardOpenings(
  { sessionId, projectId }: CardSession,
  cards: readonly DeclaredCard[],
): OpenedCard[] {
  if (projectId === undefined) return [];

  return cards.map((card) => ({
    key: keyOf(card),
    opening: {
      pluginId: card.pluginId,
      path: card.item.page,
      sessionId,
      projectId,
    },
    card,
  }));
}

// The cards the enabled Plugins declare, in Slot order, less the Plugins this Device turned off for the Slot.
function useDeclaredWorkbenchCards(): DeclaredCard[] {
  const { shows } = useSlotVisibility(sessionWorkbenchSlot.id);

  return useDeclaredItems(sessionWorkbenchSlot).filter(({ pluginId }) =>
    shows(pluginId),
  );
}

// Both the card and its full view draw the Plugin's own Page for this Session (ADR-0035, ADR-0050).
const drawnCard = (
  card: DeclaredCard,
  opening: CardPageOpening,
): SessionPluginCard => ({
  pluginId: card.pluginId,
  card: card.item,
  opening,
  page: <PluginCardPage opening={opening} />,
  tab: card.item.tab && <PluginTabPage {...opening} path={card.item.tab} />,
});

// What a header action does to a card on a phone, where there is no column: its sheet is the card's Inspector tab.
export const toggleCardSheet =
  (panels: SessionPanels): ToggleWorkbenchCard =>
  (pluginId, cardId) =>
    panels.toggle(pluginCardKey(pluginId, cardId));
