import { sessionRequestParam } from '@repo/contracts/session-route';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { chooseAnotherProject } from '#features/sessions';
import { useRememberedChoice } from '../../../../lib/product/remembered-choice';
import {
  requestedProject,
  requestedSession,
  requestedSessionWaitMs,
} from './requested-session';
import {
  type TakenSessionRequest,
  takeSessionRequest,
} from './session-request-files';
import type { AttachmentDraft, SessionOpening } from './use-session-opening';
import type { NewSessionData } from './use-new-session-data';
import { useExpired } from './use-requested-conversation';

const clearedParam = { [sessionRequestParam]: undefined };

// The Project this Device last started a Session in, which a Start Session request with no Project starts in.
export const useLastProject = (): ReturnType<typeof useRememberedChoice> =>
  useRememberedChoice('last-project');

// The request a link named, once taken from the App's Caches; null when there was none to take.
function useTakenRequest(
  id: string | undefined,
): TakenSessionRequest | null | undefined {
  const [taken, setTaken] = useState<{
    id: string;
    value: TakenSessionRequest | null;
  }>();

  useEffect(() => {
    if (!id) return;
    let live = true;
    void takeSessionRequest(id).then((value) => {
      if (live) setTaken({ id, value: value ?? null });
    });

    return (): void => {
      live = false;
    };
  }, [id]);

  return id && taken?.id === id ? taken.value : undefined;
}

const unmatchedRefusal = (name: string): string =>
  `No Project is named “${name}”. Choose one and send.`;

interface RequestedSessionWiring {
  data: NewSessionData;
  attachmentDraft: AttachmentDraft;
  sessionOpening: SessionOpening;
}

/*
 * New Session opened by the Start Session App Shortcut: it chooses the request's Project, puts its Prompt and files in
 * the Composer and sends them once the Session can open, as the person would. The request is taken off the URL once
 * handled, and each request is handled at most once.
 */
export function useRequestedSession(
  id: string | undefined,
  { data, attachmentDraft, sessionOpening }: RequestedSessionWiring,
): void {
  const focused = useIsFocused();
  const expired = useExpired(id !== undefined, requestedSessionWaitMs);
  const taken = useTakenRequest(id);
  const lastProject = useLastProject();
  const handled = useRef<string | undefined>(undefined);
  // The Project whose Composer the request was put in.
  const seededIn = useRef<string | undefined | null>(null);
  const shownProject = data.choices.project?.id;
  const projects = data.projects.data;

  useEffect(() => {
    if (!id || handled.current === id) return;

    const project =
      taken && projects
        ? requestedProject(projects, taken.request.project, lastProject.chosen)
        : { kind: 'project' as const, projectId: undefined };

    const step = requestedSession({
      requested: taken !== null,
      focused,
      expired,
      loaded: Boolean(taken && projects && lastProject.loaded),
      project,
      shownProject,
      seeded: seededIn.current === shownProject,
      edited:
        seededIn.current === shownProject &&
        attachmentDraft.draft.text !== taken?.request.prompt,
      ready: sessionOpening.session.canOpen,
    });

    if (step === 'none' || step === 'wait' || !taken) {
      if (step === 'none') handled.current = id;

      return;
    }

    if (step === 'choose' && project.kind === 'project' && project.projectId) {
      const projectId = project.projectId;
      data.setChosen((chosen) => chooseAnotherProject(chosen, projectId));

      return;
    }

    if (step === 'seed') {
      seededIn.current = shownProject;
      attachmentDraft.requestDraft(taken.request.prompt, taken.picked);

      return;
    }

    handled.current = id;

    // Only the focused page may change the URL's params; a page left behind just forgets the request.
    if (focused) router.setParams(clearedParam);

    if (step === 'refuse' && project.kind === 'unmatched')
      attachmentDraft.requestDraft(
        taken.request.prompt,
        taken.picked,
        unmatchedRefusal(project.name),
      );

    if (step === 'send')
      void sessionOpening
        .sendFirstPrompt(attachmentDraft.draft)
        .then(taken.discard);
  }, [
    id,
    taken,
    projects,
    lastProject,
    focused,
    expired,
    shownProject,
    sessionOpening,
    attachmentDraft,
    data,
  ]);
}
