import { type Dispatch, type SetStateAction, useMemo } from 'react';
import {
  noSessionPanels as noPanels,
  type SessionPanelsState,
  useFrameSessionMemory,
} from '#lib/product/frame-session-memory';

export { noPanels, type SessionPanelsState };

type HiddenPanels = Pick<SessionPanelsState, 'tabs' | 'shown'>;

// Closing the Inspector keeps its tabs to open with again.
export function hidePanels(state: SessionPanelsState): SessionPanelsState {
  if (state.tabs.length === 0) return state;

  return {
    ...noPanels,
    requests: state.requests,
    hidden: { tabs: state.tabs, shown: state.shown },
  };
}

function restoredPanels(state: SessionPanelsState): SessionPanelsState {
  const { hidden, ...rest } = state;

  if (!hidden || state.tabs.length > 0) return state;

  return { ...rest, ...hidden };
}

// Opens the Inspector with the tabs it last held, or with `panel` when it held none.
export function reopenPanels(
  state: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  const restored = restoredPanels(state);

  return restored.tabs.length > 0 ? restored : selectPanel(state, panel);
}

// Opening a tab on a closed Inspector brings back the tabs it held.
export function selectPanel(
  current: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  const state = restoredPanels(current);

  if (state.tabs.includes(panel)) return { ...state, shown: panel };

  return { ...state, tabs: [...state.tabs, panel], shown: panel };
}

// Closing the shown tab shows the last one left; a closed Inspector forgets the tab; any other tab changes nothing.
export function closePanel(
  state: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  if (state.tabs.includes(panel)) return closeOpenPanel(state, panel);

  return state.hidden?.tabs.includes(panel)
    ? closeHiddenPanel(state, state.hidden, panel)
    : state;
}

function closeHiddenPanel(
  state: SessionPanelsState,
  hidden: HiddenPanels,
  panel: string,
): SessionPanelsState {
  const { hidden: _, ...rest } = state;
  const tabs = hidden.tabs.filter((tab) => tab !== panel);

  if (tabs.length === 0) return rest;

  const shown = hidden.shown === panel ? tabs.at(-1) : hidden.shown;

  return { ...rest, hidden: { tabs, shown } };
}

function closeOpenPanel(
  state: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  const tabs = state.tabs.filter((tab) => tab !== panel);

  if (tabs.length === 0) return noPanels;

  return {
    ...state,
    tabs,
    shown: state.shown === panel ? tabs.at(-1) : state.shown,
  };
}

// Shows its panel, opening its tab; pressed again while it shows, closes that tab.
export function togglePanel(
  state: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  if (state.shown === panel) return closePanel(state, panel);

  return selectPanel(state, panel);
}

function requestPanel(
  state: SessionPanelsState,
  panel: string,
): SessionPanelsState {
  return {
    ...selectPanel(state, panel),
    requests: {
      ...state.requests,
      [panel]: (state.requests?.[panel] ?? 0) + 1,
    },
  };
}

const keptShown = (
  shown: string | undefined,
  tabs: readonly string[],
): string | undefined =>
  shown !== undefined && tabs.includes(shown) ? shown : tabs.at(-1);

// The set-aside tabs whose sections are still offered; none left forgets them.
const offeredHidden = (
  hidden: HiddenPanels,
  offered: readonly string[],
): Pick<SessionPanelsState, 'hidden'> => {
  const tabs = hidden.tabs.filter((tab) => offered.includes(tab));

  if (tabs.length === 0) return {};

  return { hidden: { tabs, shown: keptShown(hidden.shown, tabs) } };
};

// A tab exists only while its section is offered, open or set aside.
export function offeredPanels(
  state: SessionPanelsState,
  offered: readonly string[],
): SessionPanelsState {
  const gone = state.tabs.filter((tab) => !offered.includes(tab));
  const { hidden, ...open } = gone.reduce(closePanel, state);

  return hidden ? { ...open, ...offeredHidden(hidden, offered) } : open;
}

export interface SessionPanels {
  state: SessionPanelsState;
  toggle: (panel: string) => void;
  select: (panel: string) => void;
  close: (panel: string) => void;
  request: (panel: string) => void;
  // Opens the tabs a closed Inspector held, or `panel` when it held none.
  reopen: (panel: string) => void;
  // Closes the Inspector, keeping its tabs for `reopen`.
  hide: () => void;
}

type PanelChange = typeof togglePanel;

const changeWith =
  (setState: Dispatch<SetStateAction<SessionPanelsState>>) =>
  (change: PanelChange) =>
  (panel: string): void =>
    setState((current) => change(current, panel));

export type SessionPanelState = [
  SessionPanelsState,
  Dispatch<SetStateAction<SessionPanelsState>>,
];

export const useSessionPanelState = (sessionId?: string): SessionPanelState =>
  useFrameSessionMemory('tabs', sessionId);

/*
 * The tabs the Session offers as one array until they differ. The page builds the offer again with each render, and a
 * new array each time would make new panels, and redraw whatever holds them, with each chunk of a streaming reply.
 */
function useOfferedTabs(offered: readonly string[]): readonly string[] {
  // A tab key holds no NUL, so the offer joined by it names the offer.
  const key = offered.join('\0');

  return useMemo((): string[] => (key ? key.split('\0') : []), [key]);
}

/*
 * The panels for the remembered tabs, limited to the offered ones: the same object until a tab or the offer changes,
 * so what draws them is not drawn again with each render of the page.
 */
export function useOfferedPanels(
  state: SessionPanelState,
  offered: readonly string[],
): SessionPanels {
  const [remembered, setState] = state;
  const tabs = useOfferedTabs(offered);

  return useMemo(
    () => sessionPanelActions([remembered, setState], tabs),
    [remembered, setState, tabs],
  );
}

// The Inspector's tabs for one open Session, limited to the sections it offers.
export function useSessionPanels(
  offered: readonly string[],
  sessionId?: string,
): SessionPanels {
  return useOfferedPanels(useSessionPanelState(sessionId), offered);
}

function sessionPanelActions(
  [remembered, setState]: SessionPanelState,
  offered: readonly string[],
): SessionPanels {
  // A tab that is not yet offered on a page that has just opened stays remembered.
  const state = offeredPanels(remembered, offered);
  const on = changeWith(setState);

  return {
    state,
    toggle: on(togglePanel),
    select: on(selectPanel),
    close: on(closePanel),
    request: on(requestPanel),
    reopen: on(reopenPanels),
    hide: () => setState(hidePanels),
  };
}
