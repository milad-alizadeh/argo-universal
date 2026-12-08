import type * as React from 'react';
import { newWorktreeLabel } from '../composer-configuration/configuration-values';
import { SessionPillMenu, type SessionPillOption } from './session-pill-menu';
import { StartSessionRow } from './start-session-row';
import type { StartSessionInProps } from './start-session-types';

type CheckoutControlProps = Pick<StartSessionInProps, 'checkout' | 'disabled'>;

// Phones only: one stacked row under the Project, whose choices open in place (ADR-0042, proposed amendment 2026-12-08).
export function SessionCheckoutControl(
  props: CheckoutControlProps,
): React.JSX.Element {
  const newWorktree = props.checkout.newWorktree;

  return (
    <StartSessionRow>
      <SessionPillMenu
        title="Checkout"
        leading={newWorktree ? 'branch' : 'folder'}
        summary={newWorktree ? newWorktreeLabel(props.checkout) : 'Local'}
        disabled={props.disabled || !props.checkout.onNewWorktreeChange}
        value={newWorktree ? 'worktree' : 'local'}
        options={checkoutOptions}
        onValueChange={(value) => chooseCheckout(props, value)}
      />
    </StartSessionRow>
  );
}

// The same two choices the Composer's checkout picker offers, drawn as menu rows.
const checkoutOptions: readonly SessionPillOption[] = [
  { value: 'local', label: 'Local', icon: 'folder' },
  { value: 'worktree', label: 'New worktree', icon: 'branch' },
];

function chooseCheckout(props: CheckoutControlProps, value: string): void {
  if (props.disabled) return;

  props.checkout.onNewWorktreeChange?.(value === 'worktree');
}
