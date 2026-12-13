import { useEffect, useRef } from 'react';
import type { ComposerConfigurationProps } from './configuration-types';
import { currentEffort } from './configuration-values';

// A Composer without a configuration has no effort to settle.
export function useCommitEffortFallback(
  configuration: ComposerConfigurationProps | undefined,
): void {
  const effort = configuration && currentEffort(configuration);
  const fallbackValue = effort && fallbackEffortValue(effort);
  const effortConfigId = effort?.option?.configId;
  const onConfigChange = useRef(configuration?.onConfigChange);
  useEffect(() => {
    onConfigChange.current = configuration?.onConfigChange;
  });
  useEffect(() => {
    if (effortConfigId && fallbackValue)
      onConfigChange.current?.(effortConfigId, fallbackValue);
  }, [effortConfigId, fallbackValue]);
}

function fallbackEffortValue(
  effort: ReturnType<typeof currentEffort>,
): string | undefined {
  return effort.fallback ? effort.selected?.value : undefined;
}
