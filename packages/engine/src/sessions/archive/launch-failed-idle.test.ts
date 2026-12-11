import { describe, expect, it } from 'vitest';
import { requireIdle } from './archive-commands';

type IdleSources = Parameters<typeof requireIdle>[0];

type IdleActor = NonNullable<ReturnType<IdleSources['open']['session']>>;

const fakeActor = (canArchive: boolean): IdleActor => ({
  getSnapshot: () => ({
    can: (): boolean => canArchive,
  }),
});

const sourcesWith = (
  actor: IdleActor | undefined,
  launchFailed: boolean,
): IdleSources => ({
  open: {
    session: (): IdleActor | undefined => actor,
    isLaunchFailed: (): boolean => launchFailed,
  },
});

describe('requireIdle', () => {
  it('refuses an active non-archivable Session whose launch did not fail', () => {
    expect(() =>
      requireIdle(sourcesWith(fakeActor(false), false), 's1'),
    ).toThrow('Only an idle Session can be archived');
  });

  it('treats a closing Session whose launch failed as idle', () => {
    expect(() =>
      requireIdle(sourcesWith(fakeActor(false), true), 's1'),
    ).not.toThrow();
  });
});
