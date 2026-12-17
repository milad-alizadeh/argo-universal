import type { ProjectInfo } from '@repo/contracts';

// How long New Session waits to send a requested Prompt before it leaves it in the Composer.
export const requestedSessionWaitMs = 20_000;

// The Project a request starts in: a listed one, New Session's own default (undefined), or a name no Project has.
export type RequestedProject =
  | { kind: 'project'; projectId: string | undefined }
  | { kind: 'unmatched'; name: string };

const sameName = (a: string, b: string): boolean =>
  a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;

/*
 * The listed Project the Shortcut named, ignoring case. With no name, the Project this Device last started a Session
 * in on this Server while it is still listed, else New Session's own default.
 */
export function requestedProject(
  projects: readonly Pick<ProjectInfo, 'id' | 'name'>[],
  named: string | undefined,
  remembered: string | undefined,
): RequestedProject {
  if (named) {
    const project = projects.find((entry) => sameName(entry.name, named));

    return project
      ? { kind: 'project', projectId: project.id }
      : { kind: 'unmatched', name: named };
  }

  const listed = projects.some((entry) => entry.id === remembered);

  return { kind: 'project', projectId: listed ? remembered : undefined };
}

export interface RequestedSessionFacts {
  // New Session was opened by the Start Session App Shortcut and has not handled its request yet.
  requested: boolean;
  // New Session is the Screen the person is looking at.
  focused: boolean;
  // The request has waited longer than `requestedSessionWaitMs`.
  expired: boolean;
  // The request and the Server's Projects have been read.
  loaded: boolean;
  project: RequestedProject;
  // The Project New Session shows now.
  shownProject: string | undefined;
  // The request's Prompt and files are in the Composer.
  seeded: boolean;
  // The person changed the Composer's text after the request was put in it.
  edited: boolean;
  // The Empty Session's choices have settled on a connected Server, so the Session can open.
  ready: boolean;
}

export type RequestedSessionStep =
  | 'none'
  | 'wait'
  | 'choose'
  | 'seed'
  | 'send'
  | 'refuse'
  | 'drop';

/*
 * What New Session does with a request to start a Session: choose its Project, put its Prompt and files in that
 * Project's Composer, then send them as the person would once the Session can open. A name no Project has leaves the
 * Prompt in the Composer unsent. Leaving the Screen or waiting too long stops, so a Prompt is never sent by surprise;
 * whatever is already in the Composer stays there.
 */
export function requestedSession(
  facts: RequestedSessionFacts,
): RequestedSessionStep {
  if (!facts.requested) return 'none';

  if (!facts.focused || facts.expired || facts.edited) return 'drop';

  if (!facts.loaded) return 'wait';

  if (facts.project.kind === 'unmatched') return 'refuse';

  const { projectId } = facts.project;

  if (projectId && facts.shownProject !== projectId) return 'choose';

  if (!facts.seeded) return 'seed';

  return facts.ready ? 'send' : 'wait';
}
