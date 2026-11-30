import type { RefCallback } from 'react';
import type { ViewInstance } from 'react-native';

export interface ChartIntersection {
  visible?: boolean;
  attach?: RefCallback<ViewInstance>;
}

const nativeIntersection = {};

export function useChartIntersection(): ChartIntersection {
  return nativeIntersection;
}
