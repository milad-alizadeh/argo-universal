import * as React from 'react';
import { Pressable, Text } from 'react-native';
import { ListPlaceContext } from '#kit/list-place';
import { cn } from '#kit/utils';
import { Icon } from '#primitives/content/icon';
import {
  CentredModal,
  useCentredModalState,
} from '#primitives/overlays/centred-overlay';
import type { DialogContentProps as ContentProps } from './dialog-props';

// A solid card, as an alert draws. Glass over the scrim washes out to a flat grey.
const contentClassName =
  'z-50 mx-auto flex w-full flex-col gap-4 rounded-2xl bg-card p-6 min-w-90 sm:max-w-lg web:shadow-card web:animate-in web:fade-in-0 web:slide-in-from-top-1 web:max-w-full web:duration-200 native:shadow-raised';

const closeClassName =
  'absolute right-4 top-4 rounded opacity-70 active:opacity-100 web:transition-opacity web:hover:opacity-100';

const closeButton = {
  role: 'button',
  className: closeClassName,
  hitSlop: 12,
} as const;

function ContentClose(): React.JSX.Element {
  const { onOpenChange } = useCentredModalState();

  return (
    <Pressable {...closeButton} onPress={() => onOpenChange(false)}>
      <Icon
        name="close"
        className="text-foreground web:pointer-events-none shrink-0"
      />
      <Text className="sr-only">Close</Text>
    </Pressable>
  );
}

// The centred card of a dialog, with its close button.
export function DialogBody(props: ContentProps): React.JSX.Element {
  return (
    <CentredModal {...modalProps(props)}>
      <ListPlaceContext value="page">{props.children}</ListPlaceContext>
      {props.showClose === false ? null : <ContentClose />}
    </CentredModal>
  );
}

// A dialog that fits its content draws no padding, gap or minimum width of its own.
export const fitClassName =
  'w-auto min-w-0 gap-0 overflow-hidden p-0 sm:max-w-none';

type ModalProps = Omit<React.ComponentProps<typeof CentredModal>, 'children'>;

function modalProps(props: ContentProps): ModalProps {
  return {
    accessibilityLabel: props.accessibilityLabel,
    // A picture has no DialogTitle; its label gives the web's screen readers a title. Other dialogs show their own.
    label: props.size === 'fit' ? props.accessibilityLabel : undefined,
    dismissible: props.dismissible,
    onCloseAutoFocus: props.onCloseAutoFocus,
    className: cn(
      contentClassName,
      props.size === 'sm' && 'sm:max-w-100',
      props.size === 'lg' && 'web:w-128',
      props.size === 'fit' && fitClassName,
      props.className,
    ),
  };
}
