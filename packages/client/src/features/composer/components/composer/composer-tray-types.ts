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
  // The Changes chip a phone's Todos row carries; nothing on a wide window, or with no changes.
  changes?: ReactNode;
};

export type PlanLayout = WrittenPlanLayout & LivePlanLayout;

export type StatusLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'status'>;
};

export type CheckoutLayout = Pick<ComposerLayout, 'inactive'> & {
  props: Pick<ComposerProps, 'configuration'>;
};

export type WideStatusLayout = StatusLayout & CheckoutLayout;

export type BottomTrayLayout = WideStatusLayout & Pick<ComposerLayout, 'wide'>;
