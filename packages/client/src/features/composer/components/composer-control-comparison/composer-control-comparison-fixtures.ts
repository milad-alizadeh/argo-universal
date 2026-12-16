import { defaultEffortConfiguration } from '../composer-configuration/composer-configuration-fixtures';
import { runningWork } from '../composer-status/composer-status-fixtures';
import { runningTodos } from '../composer-status/composer-todos-fixtures';
import { smartZoneContext } from '../composer-status/context-control-fixtures';
import type { ComposerControlComparisonProps } from './composer-control-comparison.mocks';

export const sharedControls = {
  configuration: defaultEffortConfiguration.configuration,
  status: {
    ...runningWork.status,
    context: smartZoneContext.context,
    usage: {
      limits: [
        { label: '5-hour limit', usedPercent: 54, resets: 'Resets in 2h 14m' },
      ],
    },
  },
  entries: runningTodos.entries,
  disabled: false,
} satisfies ComposerControlComparisonProps;
