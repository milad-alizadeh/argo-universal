import type { SessionPanelsState } from '#features/sessions';
import {
  isRunKey,
  isShellKey,
  type TerminalKey,
  runTabKey,
  shellTabKey,
} from './session-terminal-keys';

// The Runs and shells whose Terminals the Session can show.
export interface TerminalControls {
  runs: readonly { name: string }[];
  shells?: readonly { id: string }[];
}

// What the header's Terminal icon does: hide the shown Terminal, bring back the last one, or offer the choices when none is open.
export type TerminalEntry =
  | { kind: 'hide' }
  | { kind: 'show'; key: TerminalKey }
  | { kind: 'choose' };

// A Run's Terminal lasts while the Run is listed, a shell's while the shell is.
function isLive(
  controls: TerminalControls | undefined,
  key: string | undefined,
): key is TerminalKey {
  if (key === undefined) return false;

  if (isRunKey(key))
    return controls?.runs.some(({ name }) => runTabKey(name) === key) ?? false;

  return (
    (isShellKey(key) &&
      controls?.shells?.some(({ id }) => shellTabKey(id) === key)) ??
    false
  );
}

// A hidden Inspector holds its tabs aside, so they still count as the Terminals the Session had open.
const heldTabs = ({ tabs, hidden }: SessionPanelsState): readonly string[] =>
  tabs.length > 0 ? tabs : (hidden?.tabs ?? []);

export function terminalEntry(
  controls: TerminalControls | undefined,
  state: SessionPanelsState,
): TerminalEntry {
  if (isLive(controls, state.shown)) return { kind: 'hide' };

  const held = heldTabs(state).filter((key): key is TerminalKey =>
    isLive(controls, key),
  );

  const last = held.find((key) => key === state.hidden?.shown);
  const key = last ?? held.at(-1);

  return key ? { kind: 'show', key } : { kind: 'choose' };
}
