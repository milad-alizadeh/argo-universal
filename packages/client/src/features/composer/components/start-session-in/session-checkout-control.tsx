import {
  MenuTrigger,
  type MenuTriggerProps,
} from '@repo/kit/primitives/overlays/menu';
import type * as React from 'react';
import { CheckoutContents } from '../composer-configuration/composer-configuration';
import { newWorktreeLabel } from '../composer-configuration/configuration-values';
import { ComposerPopover } from '../composer-popover/composer-popover';
import { StartSessionRow } from './start-session-row';
import type { StartSessionInProps } from './start-session-types';

type CheckoutControlProps = Pick<StartSessionInProps, 'checkout' | 'disabled'>;

export function SessionCheckoutControl(
  props: CheckoutControlProps,
): React.JSX.Element {
  return (
    <StartSessionRow>
      <ComposerPopover
        listContent
        label="Checkout"
        trigger={checkoutTrigger(props)}
      >
        {(close) => checkoutContents(props, close)}
      </ComposerPopover>
    </StartSessionRow>
  );
}

// Phones only: one stacked row under the Project, bare as the choices above it are.
function checkoutTrigger(props: CheckoutControlProps): React.JSX.Element {
  return (
    <MenuTrigger
      {...checkoutButtonLabels(props)}
      bare
      disabled={props.disabled || !props.checkout.onNewWorktreeChange}
      accessibilityLabel="Checkout"
    />
  );
}

function checkoutButtonLabels(
  props: Pick<CheckoutControlProps, 'checkout'>,
): Pick<MenuTriggerProps, 'label' | 'icon'> {
  return props.checkout.newWorktree
    ? { label: newWorktreeLabel(props.checkout), icon: 'branch' }
    : { label: 'Local', icon: 'folder' };
}

function checkoutContents(
  props: CheckoutControlProps,
  close: () => void,
): React.JSX.Element {
  return (
    <CheckoutContents
      checkout={props.checkout}
      disabled={props.disabled ?? false}
      close={close}
    />
  );
}
