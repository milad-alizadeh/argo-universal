import type { ReactNode } from 'react';
import type { ComposerLayout, ComposerProps } from './composer-types';

export type WrittenPlanLayout = Pick<ComposerLayout, 'composerId'> & {
  props: Pick<
    ComposerProps,
    'permissionRequest' | 'elicitation' | 'writtenPlan' | 'callout'
  >;
};

export type LivePlanLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'status' | 'changes'>;
  // The Changes entry the Todos row carries, on every width; nothing with no changes.
  changes?: ReactNode;
};

export type PlanLayout = WrittenPlanLayout &
  LivePlanLayout &
  Pick<ComposerLayout, 'wide'>;

export type StatusLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'status'>;
};

export type CheckoutLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'configuration'>;
};

export type WideStatusLayout = StatusLayout & CheckoutLayout;

export type BottomTrayLayout = WideStatusLayout & Pick<ComposerLayout, 'wide'>;
