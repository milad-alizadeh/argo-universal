import type { StoppedTurnCalloutProps } from './stopped-turn-callout';

type CalloutState = Omit<StoppedTurnCalloutProps, 'onRetry'>;

export const restartedCallout: CalloutState = {
  reason: 'The Server restarted during this Turn',
};

export const titleOnlyCallout: CalloutState = {
  reason: undefined,
};

export const stoppedCallout: CalloutState = {
  title: 'Turn stopped',
  tone: 'neutral',
  reason: 'You stopped after 1m 20s',
};

export const outputLimitCallout: CalloutState = {
  tone: 'warning',
  reason: 'Stopped at the output limit',
};
