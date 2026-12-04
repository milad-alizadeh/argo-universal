import { useEffect, useMemo } from 'react';
import { type PageOpening, usePluginPageAvailability } from '#features/plugins';
import { closeSessionPanel } from '#features/sessions';

export interface PluginCardOpening {
  key: string;
  opening: PageOpening;
}

// Two cards can declare the same Page. One observer and one live follow are enough.
const pageIdentity = ({ pluginId, path }: PageOpening): string =>
  JSON.stringify([pluginId, path]);

interface CardPages {
  filled: readonly string[];
  live: readonly PageOpening[];
}

function uniqueOpenings(cards: readonly PluginCardOpening[]): PageOpening[] {
  const pages = new Map<string, PageOpening>();

  for (const { opening } of cards) pages.set(pageIdentity(opening), opening);

  return [...pages.values()];
}

type Availability = ReturnType<typeof usePluginPageAvailability>[number];

interface CardKeysByContent {
  filled: string[];
  empty: string[];
}

function keysByContent(
  cards: readonly PluginCardOpening[],
  openings: readonly PageOpening[],
  observed: readonly Availability[],
): CardKeysByContent {
  const byPage = new Map(
    openings.map((opening, at) => [pageIdentity(opening), observed[at]]),
  );

  const filled: string[] = [];
  const empty: string[] = [];

  for (const { key, opening } of cards) {
    const content = byPage.get(pageIdentity(opening))?.content;

    if (content === 'filled') filled.push(key);

    if (content === 'empty') empty.push(key);
  }

  return { filled, empty };
}

export function useWorkbenchCardPages(
  sessionId: string,
  cards: readonly PluginCardOpening[],
): CardPages {
  const openings = useMemo(() => uniqueOpenings(cards), [cards]);
  const observed = usePluginPageAvailability(openings);

  const { filled, empty } = useMemo(
    () => keysByContent(cards, openings, observed),
    [cards, openings, observed],
  );

  // Keep remembered tabs while their Pages are pending. A successful empty answer closes its tab for good.
  useEffect(() => {
    for (const key of empty) closeSessionPanel(sessionId, key);
  }, [empty, sessionId]);

  return {
    filled,
    live: openings.filter((_, at) => observed[at]?.live),
  };
}
