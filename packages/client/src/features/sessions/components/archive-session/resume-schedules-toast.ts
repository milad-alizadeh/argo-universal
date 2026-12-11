import type { Toast } from '@repo/kit/primitives/overlays/toast';

export function resumeSchedulesToast(count: number, resume: () => void): Toast {
  return {
    tone: 'success',
    title:
      count === 1
        ? 'Resume paused Schedule?'
        : `Resume ${count} paused Schedules?`,
    action: { label: 'Resume', onPress: resume },
  };
}
