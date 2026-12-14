import type {
  LegendListProps,
  LegendListRef,
} from '@legendapp/list/react-native';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import { type RefObject, useRef, useState } from 'react';
import { type FeedRowData, rowKey } from './feed-row-data';

export type PinnedPrompt = LegendListProps<FeedRowData>['anchoredEndSpace'];

type OnReady = NonNullable<PinnedPrompt>['onReady'];

type FeedList = RefObject<LegendListRef | null>;

// Whether a Prompt keeps room below it, and whether it moves into place or is there already.
type Room = 'none' | 'lands' | 'moves';

// The newest Prompt when the Feed opened, whether its Turn was still running, whether the Feed opened away from its end, and every row it opened on.
interface OpenedOn {
  key: string | undefined;
  live: boolean;
  away: boolean;
  keys: ReadonlySet<string>;
}

// Where the newest Prompt sits among the rows now, against what the Feed opened on.
interface PromptPlace {
  rows: readonly FeedRowData[];
  index: number;
  opened: OpenedOn;
}

const isPrompt = ({ entry }: FeedRowData): boolean =>
  entry.type === 'row' && entry.row.sessionUpdate === 'user_message';

const isLive = ({ entry }: FeedRowData): boolean =>
  entry.type === 'live_header';

function openedOn(rows: readonly FeedRowData[], away: boolean): OpenedOn {
  const prompt = rows.findLast(isPrompt);

  return {
    key: prompt && rowKey(prompt),
    live: rows.some(isLive),
    away,
    keys: new Set(rows.map(rowKey)),
  };
}

/*
 * A Prompt with a row the Feed opened on below it paged in from older history, however new it is to the
 * list. A Turn longer than a page keeps its Prompt back there. A Prompt that arrived since stands below every
 * row the Feed opened on.
 */
const fromHistory = ({ rows, index, opened }: PromptPlace): boolean =>
  rows.some((row, at) => at > index && opened.keys.has(rowKey(row)));

// The Prompt the Feed opened on lands in place while its Turn runs, unless the Feed opened at the reader's place; it keeps no room once settled.
const roomAtOpen = (opened: OpenedOn): Room =>
  opened.live && !opened.away ? 'lands' : 'none';

// A Prompt that arrived since the Feed opened moves into place; one that paged in from history keeps no room.
const roomSince = (place: PromptPlace): Room =>
  fromHistory(place) ? 'none' : 'moves';

function roomFor(
  rows: readonly FeedRowData[],
  index: number,
  opened: OpenedOn | undefined,
): Room {
  const prompt = rows[index];

  if (!prompt || !opened) return 'none';

  const place = { rows, index, opened };

  return rowKey(prompt) === opened.key ? roomAtOpen(opened) : roomSince(place);
}

// What the Feed opened on, read once from its first rows.
function useOpenedOn(
  rows: readonly FeedRowData[],
  away: boolean,
): OpenedOn | undefined {
  const [opened, setOpened] = useState<OpenedOn>();

  if (!opened && rows.length) setOpened(openedOn(rows, away));

  return opened;
}

/*
 * Whether the newest Prompt arrived while the reader was away from the Feed's end, read once as it arrives. A Prompt
 * from another Device, or a Sent Prompt, arriving while the reader reads back leaves them where they are.
 */
function useArrivedAway(key: string | undefined, atEnd: boolean): boolean {
  const [arrival, setArrival] = useState<{ key: string; away: boolean }>();

  if (key !== undefined && arrival?.key !== key)
    setArrival({ key, away: !atEnd });

  return arrival && arrival.key === key ? arrival.away : !atEnd;
}

interface Landing {
  room: Exclude<Room, 'none'>;
  index: number;
  offset: number;
  animated: boolean;
}

/*
 * A Prompt that just arrived scrolls to itself, at the top of the view below the header. Measured, an animated scroll
 * to the end let the answer growing meanwhile push the Prompt up out of the view (#1625). A Turn already running when
 * the Feed opened at its end lands there without motion, where the room below its Prompt puts the Prompt at the top.
 */
function land(
  list: FeedList,
  { room, index, offset, animated }: Landing,
): void {
  if (room === 'moves') {
    void list.current?.scrollToIndex({
      index,
      viewPosition: 0,
      viewOffset: offset,
      animated,
    });

    return;
  }

  void list.current?.scrollToEnd({ animated: false });
}

/*
 * Scrolls each Prompt into place once, the first time it and every row after it have measured. Once its answer has
 * outgrown the room, which is then empty, the Prompt is told as outgrown and lets go: the room has nothing left to
 * keep, and Legend resizing it as older rows page in above would move the row being read.
 */
interface Placing {
  offset: number;
  room: Room;
  onOutgrown: (key: string) => void;
}

function useScrollIntoPlace(
  list: FeedList,
  { offset, room, onOutgrown }: Placing,
): OnReady {
  const placed = useRef('');
  const reduced = useReducedMotionNow();

  return ({ anchorKey, anchorIndex, size }) => {
    if (room === 'none' || anchorIndex === undefined || anchorKey === undefined)
      return;

    if (anchorKey !== placed.current) {
      placed.current = anchorKey;
      land(list, { room, index: anchorIndex, offset, animated: !reduced });
    }

    if (size === 0) onOutgrown(anchorKey);
  };
}

/*
 * A Prompt that arrives while the reader is at the Feed's end rests at the top of the view, with room kept below it
 * for the answer, so the answer writes downward into that room and the Feed never scrolls while it streams. Once the
 * answer outgrows the room it runs on below the view, where Jump to latest offers it, and the Prompt keeps no room. A Turn still running when the
 * Feed opens at its end lands in place without motion; a settled one keeps no room, so the Feed ends above the
 * Composer. A Prompt that pages in above, from a Turn longer than a page, is history and pins nothing, as does one
 * that arrives while the reader is away from the end.
 */
export interface PinnedPromptPlace {
  // How far below the view's top the Prompt rests.
  offset: number;
  // Whether the reader is at the Feed's end.
  atEnd: boolean;
  // Whether the Feed opened at the reader's place rather than at its end.
  opensAway: boolean;
}

// The room kept below the newest Prompt, and whether that Prompt's answer outgrew its room and let go.
export interface Pinning {
  space: PinnedPrompt;
  letGo: boolean;
}

export function usePinnedPrompt(
  list: FeedList,
  rows: readonly FeedRowData[],
  place: PinnedPromptPlace,
): Pinning {
  const [outgrown, setOutgrown] = useState<string>();
  const prompt = rows.findLast(isPrompt);
  const letGo = prompt !== undefined && rowKey(prompt) === outgrown;

  return {
    space: usePinnedSpace(list, rows, { place, outgrown, setOutgrown }),
    letGo,
  };
}

interface Outgrowing {
  place: PinnedPromptPlace;
  outgrown: string | undefined;
  setOutgrown: (key: string) => void;
}

function usePinnedSpace(
  list: FeedList,
  rows: readonly FeedRowData[],
  { place: { offset, atEnd, opensAway }, outgrown, setOutgrown }: Outgrowing,
): PinnedPrompt {
  const anchorIndex = rows.findLastIndex(isPrompt);
  const prompt = rows[anchorIndex];
  const room = roomFor(rows, anchorIndex, useOpenedOn(rows, opensAway));
  const key = prompt && rowKey(prompt);
  const arrivedAway = useArrivedAway(key, atEnd);

  const onReady = useScrollIntoPlace(list, {
    offset,
    room,
    onOutgrown: setOutgrown,
  });

  if (room === 'none' || (room === 'moves' && arrivedAway)) return undefined;

  if (key === outgrown) return undefined;

  return { anchorIndex, anchorOffset: offset, onReady };
}
