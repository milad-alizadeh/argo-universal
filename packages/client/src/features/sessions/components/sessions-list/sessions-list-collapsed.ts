import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { projectHeadingId } from '../sessions-list-entries';
import type { SessionsListProps } from './sessions-list-props';

export interface CollapsedProjects {
  collapsed: ReadonlySet<string>;
  // Projects fading their rows out before they collapse.
  closing: ReadonlySet<string>;
  toggleProject: (id: string) => void;
}

// How long a Project's rows fade before they leave.
const closeMilliseconds = 150;

const withId = (ids: ReadonlySet<string>, id: string): Set<string> =>
  new Set(ids).add(id);

function withoutId(ids: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(ids);
  next.delete(id);

  return next;
}

type SetIds = Dispatch<SetStateAction<ReadonlySet<string>>>;

// Runs a callback later; timers still pending when the list goes are cleared.
function useLater(): (callback: () => void, milliseconds: number) => void {
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;

    return (): void => {
      for (const timer of pending) clearTimeout(timer);
    };
  }, []);

  return useCallback((callback, milliseconds) => {
    timers.current.add(setTimeout(callback, milliseconds));
  }, []);
}

type SetProjectCollapsed = (id: string, collapsed: boolean) => void;

function useClosing(
  setClosing: SetIds,
  setProjectCollapsed: SetProjectCollapsed,
): (id: string) => void {
  const later = useLater();

  return useCallback(
    (id: string) => {
      setClosing((current) => withId(current, id));
      later(() => {
        setProjectCollapsed(id, true);
        setClosing((current) => withoutId(current, id));
      }, closeMilliseconds);
    },
    [later, setClosing, setProjectCollapsed],
  );
}

type ProjectSessions = Pick<SessionsListProps, 'projects' | 'sessions'>;

type CollapseChoices = ReadonlyMap<string, boolean>;

function collapsedProjectHeadings(
  { projects, sessions }: ProjectSessions,
  choices: CollapseChoices,
): ReadonlySet<string> {
  const populated = new Set(sessions.map((session) => session.projectId));
  const collapsed = new Set<string>();

  for (const project of projects) {
    const id = projectHeadingId(project.id);

    if (choices.get(id) ?? !populated.has(project.id)) collapsed.add(id);
  }

  return collapsed;
}

export function useCollapsedProjects({
  projects,
  sessions,
}: ProjectSessions): CollapsedProjects {
  const [choices, setChoices] = useState<CollapseChoices>(new Map());
  const [closing, setClosing] = useState<ReadonlySet<string>>(new Set());

  const collapsed = useMemo(
    () => collapsedProjectHeadings({ projects, sessions }, choices),
    [projects, sessions, choices],
  );

  const setProjectCollapsed = useCallback<SetProjectCollapsed>((id, value) => {
    setChoices((current) => new Map(current).set(id, value));
  }, []);

  const close = useClosing(setClosing, setProjectCollapsed);

  const toggleProject = useCallback(
    (id: string) => {
      if (closing.has(id)) return;

      if (collapsed.has(id)) setProjectCollapsed(id, false);
      else close(id);
    },
    [collapsed, closing, close, setProjectCollapsed],
  );

  return { collapsed, closing, toggleProject };
}
