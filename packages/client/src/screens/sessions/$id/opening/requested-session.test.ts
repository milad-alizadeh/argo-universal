import { describe, expect, it } from 'vitest';
import {
  type RequestedSessionFacts,
  requestedProject,
  requestedSession,
} from './requested-session';

const projects = [
  { id: 'p-web', name: 'web-shop' },
  { id: 'p-argo', name: 'argo-universal' },
];

describe('the Project a Start Session request starts in', () => {
  it('is the listed Project with the name the Shortcut gave, whatever its case', () => {
    expect(requestedProject(projects, 'Argo-Universal', 'p-web')).toEqual({
      kind: 'project',
      projectId: 'p-argo',
    });
  });

  it('is none when no listed Project has that name, so nothing is sent to the wrong one', () => {
    expect(requestedProject(projects, 'argo', 'p-web')).toEqual({
      kind: 'unmatched',
      name: 'argo',
    });
  });

  it('is the Project this Device last started a Session in when the Shortcut names none', () => {
    expect(requestedProject(projects, undefined, 'p-argo')).toEqual({
      kind: 'project',
      projectId: 'p-argo',
    });
  });

  it("is New Session's own default when the remembered Project is no longer listed", () => {
    expect(requestedProject(projects, undefined, 'p-gone')).toEqual({
      kind: 'project',
      projectId: undefined,
    });
  });
});

const ready: RequestedSessionFacts = {
  requested: true,
  focused: true,
  expired: false,
  loaded: true,
  project: { kind: 'project', projectId: 'p-argo' },
  shownProject: 'p-argo',
  seeded: true,
  edited: false,
  ready: true,
};

describe('a Session New Session was opened to start', () => {
  it('sends the Prompt once it is in the Composer and the Session can open', () => {
    expect(requestedSession(ready)).toBe('send');
  });

  it('does nothing when the page was not opened by the Shortcut', () => {
    expect(requestedSession({ ...ready, requested: false })).toBe('none');
  });

  it('waits while the request and the Projects are read', () => {
    expect(requestedSession({ ...ready, loaded: false })).toBe('wait');
  });

  it('chooses the Project before it puts the Prompt in that Project\'s Composer', () => {
    expect(
      requestedSession({ ...ready, shownProject: 'p-web', seeded: false }),
    ).toBe('choose');
  });

  it('puts the Prompt and files in the Composer once the Project is shown', () => {
    expect(requestedSession({ ...ready, seeded: false })).toBe('seed');
  });

  it("keeps New Session's own Project when the request names none and none is remembered", () => {
    expect(
      requestedSession({
        ...ready,
        project: { kind: 'project', projectId: undefined },
        shownProject: 'p-web',
        seeded: false,
      }),
    ).toBe('seed');
  });

  it('waits while the Server, Project or Agent is still settling', () => {
    expect(requestedSession({ ...ready, ready: false })).toBe('wait');
  });

  it('leaves the Prompt in the Composer, unsent, when no Project has the name', () => {
    expect(
      requestedSession({
        ...ready,
        project: { kind: 'unmatched', name: 'argo' },
        seeded: false,
      }),
    ).toBe('refuse');
  });

  it('stops once it has waited too long, so a Prompt is never sent by surprise later', () => {
    expect(requestedSession({ ...ready, ready: false, expired: true })).toBe(
      'drop',
    );
  });

  it('stops when the person edits the Prompt before it is sent, and their edit stays', () => {
    expect(requestedSession({ ...ready, edited: true })).toBe('drop');
  });

  it('stops once the person has left the page', () => {
    expect(requestedSession({ ...ready, focused: false })).toBe('drop');
  });
});
