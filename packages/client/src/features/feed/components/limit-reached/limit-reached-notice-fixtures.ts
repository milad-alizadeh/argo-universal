import type { LimitReachedNoticeProps } from './limit-reached-notice';

type LimitState = Omit<LimitReachedNoticeProps, 'onHandoff'>;

// Another Agent has credit, so the Notice offers it by name.
export const anotherAgentHasCredit = {
  agentName: 'Atlas',
  limitLabel: '5-hour limit',
  resets: 'Resets in 2h 14m',
  suggested: { id: 'nova', name: 'Nova' },
} satisfies LimitState;

// No other Agent is known to have credit: the Notice only opens the dialog.
export const noAgentSuggested = {
  agentName: 'Atlas',
  limitLabel: 'Weekly limit',
  resets: 'Resets in 3d 4h',
} satisfies LimitState;
