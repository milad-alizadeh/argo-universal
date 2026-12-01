import type { KitProps } from '../../kit-props';

export type SegmentedControlProps = KitProps<'SegmentedControl'> & {
  sizing?: 'equal' | 'intrinsic';
};

export type SegmentOption = SegmentedControlProps['options'][number];

export const segmentedLabelSize = 13;
