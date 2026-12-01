import type { ReactNode } from 'react';
import type { ComposerProps } from './composer-types';

// What a call here draws along the card's top edge, if anything.
export const edgeOf = ({
  conversation,
}: Pick<ComposerProps, 'conversation'>): ReactNode =>
  conversation && 'edge' in conversation ? conversation.edge : null;

// What a call here draws round the card's whole edge, if anything.
export const rimOf = ({
  conversation,
}: Pick<ComposerProps, 'conversation'>): ReactNode =>
  conversation && 'rim' in conversation ? conversation.rim : null;

// The call's timer, for the toolbar, if the call here has one.
export const clockOf = ({
  conversation,
}: Pick<ComposerProps, 'conversation'>): ReactNode =>
  conversation && 'clock' in conversation ? conversation.clock : null;
