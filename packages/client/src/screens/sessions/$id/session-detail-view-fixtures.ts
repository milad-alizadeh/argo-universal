import type { ContextUsage } from '@repo/contracts';
import { composerStatus } from '#features/sessions';
import { composerFastModeConfiguration } from '../../../../mocks/composer-mock';
import type { OpenSessionViewProps } from './session-detail-view';
import { idleSession, longSession } from './session-detail-view.mocks';

function contextEstimate(
  scope: NonNullable<ContextUsage['scope']>,
): OpenSessionViewProps['composer'] {
  const usage = { used: 34_000, size: 200_000, scope };

  return { ...idleSession.composer, status: composerStatus(null, usage) };
}

export const estimateSources = {
  'Last model call': contextEstimate('model-call'),
  'Opening report': contextEstimate('unverified'),
};

export const estimatedContext = {
  ...idleSession,
  state: 'open',
  composer: estimateSources['Last model call'],
} as const;

export const ConfigurationOverFeed = {
  ...longSession,
  state: 'open',
  composer: {
    ...longSession.composer,
    configuration: composerFastModeConfiguration(false),
  },
} as const;

// The Agent is now signed in to another account; the Session stays on the one it started on.
export const onEarlierAccount = {
  ...idleSession,
  state: 'open',
  earlierAccount: { name: 'you@work.example (Company)' },
} as const;
