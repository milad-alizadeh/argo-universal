import { sessionRequestParam } from '@repo/contracts/session-route';
import { router, useIsFocused } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { chooseAnotherProject } from '#features/sessions';
import { useRememberedChoice } from '../../../../lib/product/remembered-choice';
import {
  type RequestedProject,
  type RequestedSessionFacts,
  type RequestedSessionStep,
  requestedProject,
  requestedSession,
  requestedSessionWaitMs,
} from './requested-session';
import {
  type TakenSessionRequest,
  takeSessionRequest,
} from './session-request-files';
import { useExpired } from './use-expired';
import type { NewSessionData } from './use-new-session-data';
import type { AttachmentDraft, SessionOpening } from './use-session-opening';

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

// What one pass over a taken request reads: the request, the Project it starts in, and New Session as it is now.
interface RequestedSessionPass {
  taken: TakenSessionRequest;
  project: RequestedProject;
  shownProject: string | undefined;
  // The Project whose Composer the request was put in; null until it is put in one.
  seededIn: RefObject<string | undefined | null>;
  wiring: RequestedSessionWiring;
}

type StepAction = (pass: RequestedSessionPass) => void;

const putInComposer = (pass: RequestedSessionPass, refusal?: string): void =>
  pass.wiring.attachmentDraft.requestDraft({
    text: pass.taken.request.prompt,
    picked: pass.taken.picked,
    refusal,
  });

const stepActions: Record<
  Exclude<RequestedSessionStep, 'none' | 'wait'>,
  StepAction
> = {
  choose: ({ project, wiring }) => {
    const projectId = project.kind === 'project' && project.projectId;

    if (projectId)
      wiring.data.setChosen((chosen) =>
        chooseAnotherProject(chosen, projectId),
      );
  },
  seed: (pass) => {
    pass.seededIn.current = pass.shownProject;
    putInComposer(pass);
  },
  refuse: (pass) =>
    putInComposer(
      pass,
      pass.project.kind === 'unmatched'
        ? unmatchedRefusal(pass.project.name)
        : undefined,
    ),
  // A request stopped before it reached the Composer is put there, so its Prompt and files are never lost.
  drop: (pass) => {
    if (pass.seededIn.current === null) putInComposer(pass);
  },
  // The files stay until the Prompt is handed over, since a failed upload puts it back in the Composer.
  send: ({ taken, wiring: { sessionOpening, attachmentDraft } }) =>
    void sessionOpening
      .sendFirstPrompt(attachmentDraft.draft)
      .then((sent) => sent && taken.discard()),
};

// The steps after which the request is done with.
const finalSteps = new Set<RequestedSessionStep>(['refuse', 'drop', 'send']);

interface FactsInput {
  taken: TakenSessionRequest | null | undefined;
  project: RequestedProject;
  loaded: boolean;
  focused: boolean;
  expired: boolean;
  shownProject: string | undefined;
  seededIn: string | undefined | null;
  draftText: string;
  ready: boolean;
}

function requestFacts(input: FactsInput): RequestedSessionFacts {
  const seeded = input.seededIn === input.shownProject;

  return {
    requested: input.taken !== null,
    focused: input.focused,
    expired: input.expired,
    loaded: input.loaded,
    project: input.project,
    shownProject: input.shownProject,
    seeded,
    edited: seeded && input.draftText !== input.taken?.request.prompt,
    ready: input.ready,
  };
}

const defaultProject: RequestedProject = {
  kind: 'project',
  projectId: undefined,
};

/*
 * New Session opened by the Start Session App Shortcut: it chooses the request's Project, puts its Prompt and files in
 * the Composer and sends them once the Session can open, as the person would. The request is taken off the URL once
 * handled, and each request is handled at most once.
 */
export function useRequestedSession(
  id: string | undefined,
  wiring: RequestedSessionWiring,
): void {
  const focused = useIsFocused();
  const expired = useExpired(id !== undefined, requestedSessionWaitMs);
  const taken = useTakenRequest(id);
  const lastProject = useLastProject();
  const handled = useRef<string | null>(null);
  const seededIn = useRef<string | undefined | null>(null);
  const shownProject = wiring.data.choices.project?.id;
  const projects = wiring.data.projects.data;

  useEffect(() => {
    if (!id || handled.current === id) return;
    const loaded = Boolean(taken && projects && lastProject.loaded);

    const project =
      taken && projects
        ? requestedProject(projects, taken.request.project, lastProject.chosen)
        : defaultProject;

    const step = requestedSession(
      requestFacts({
        taken,
        project,
        loaded,
        focused,
        expired,
        shownProject,
        seededIn: seededIn.current,
        draftText: wiring.attachmentDraft.draft.text,
        ready: wiring.sessionOpening.session.canOpen,
      }),
    );

    if (step === 'none') handled.current = id;

    if (step === 'none' || step === 'wait' || !taken) return;

    if (finalSteps.has(step)) {
      handled.current = id;

      // Only the focused Screen may change the URL's params.
      if (focused) router.setParams(clearedParam);
    }

    stepActions[step]({ taken, project, shownProject, seededIn, wiring });
  }, [
    id,
    taken,
    projects,
    lastProject,
    focused,
    expired,
    shownProject,
    wiring,
  ]);
}
