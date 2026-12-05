import type { SessionWorkbenchCard } from '@repo/contracts/plugins/declared-slots';
import type { ReactNode } from 'react';
import type { PageOpening } from '#features/plugins';
import { pluginSymbol } from '../../../../lib/product/plugin-symbol';
import type { PluginCardLine } from './plugin-card-rows';
import type { SessionSection } from './session-section';

/*
 * One Plugin's Workbench card as the Session draws it: what the Plugin's manifest declares, and the Plugin's own
 * pages inside it. `page` fills the card and `tab` its full view, which only a card that declares one has.
 */
export interface SessionPluginCard {
  pluginId: string;
  card: SessionWorkbenchCard;
  page: ReactNode;
  tab?: ReactNode;
  // The phone Workbench observes the Page itself, or uses the lines supplied by a presentation story.
  opening?: PageOpening;
  lines?: readonly PluginCardLine[];
}

/*
 * A Plugin's card keys its Section by the Plugin and the card, so two Plugins' card ids never meet and neither
 * reaches one of Argo's own keys.
 */
export const pluginCardKey = (pluginId: string, cardId: string): string =>
  `plugin:${pluginId}/${cardId}`;

/*
 * A Plugin's card as a Section (ADR-0039): Argo draws the card, its place in the column and its Inspector tab, and
 * the Plugin draws the pages inside them. A card the Plugin gave no full view stays a card and opens nothing.
 */
export const pluginCardSection = (card: SessionPluginCard): SessionSection => ({
  key: pluginCardKey(card.pluginId, card.card.id),
  title: card.card.title,
  icon: pluginSymbol(card.card.icon),
  // The App hands over only the cards the Plugins declare, this Device shows and whose page answered something.
  offered: () => true,
  card: (_content, tab) => ({
    summary: card.page,
    onOpen: card.tab ? tab.open : undefined,
    noRows: true,
  }),
  tab: () => ({ body: card.tab }),
  // A phone has no column: the card's full view, or the card itself, is the sheet.
  phone: () => ({ sheetHeader: undefined, body: card.tab ?? card.page }),
});
