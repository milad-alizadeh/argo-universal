import { describe, expect, it } from 'vitest';
import type { SessionActorRef } from '../session-machine';
import { requireIdle } from './archive-commands';

const fakeActor = (options: {
  canArchive: boolean;
  openError: { type: 'failed'; message: string } | null;
}): SessionActorRef =>
  ({
    getSnapshot: () => ({
      can: () => options.canArchive,
      context: { openError: options.openError },
    }),
  }) as unknown as SessionActorRef;

const sourcesWith = (actor: SessionActorRef | undefined) =>
  ({
    open: { session: () => actor },
  }) as unknown as Parameters<typeof requireIdle>[0];

describe('requireIdle', () => {
  it('refuses an active non-archivable Session whose launch did not fail', () => {
    const actor = fakeActor({ canArchive: false, openError: null });

    expect(() => requireIdle(sourcesWith(actor), 's1')).toThrow(
      'Only an idle Session can be archived',
    );
  });

  it('treats a closing Session whose launch failed as idle', () => {
    const actor = fakeActor({
      canArchive: false,
      openError: {
        type: 'failed',
        message: 'The Agent did not offer model=old',
      },
    });

    expect(() => requireIdle(sourcesWith(actor), 's1')).not.toThrow();
  });
});
