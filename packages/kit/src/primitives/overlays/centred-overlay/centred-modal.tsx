import * as RadixDialog from '@radix-ui/react-dialog';
import {
  useRef,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { type GestureResponderEvent, Pressable, View } from 'react-native';
import { cn } from '#kit/utils';
import { glassMaterialClass } from '#primitives/content/liquid-glass';
import {
  triggerChild,
  type TriggerElement,
} from '#primitives/overlays/open-state';
import type {
  CentredModalFrameProps,
  CentredModalRootProps,
} from './centred-modal-props';
import { CentredModalProvider } from './centred-modal-provider';
import { useCentredModalState } from './centred-modal-state';
import { CentredModalTitle } from './centred-modal-text';
import {
  centredModalContentAttribute,
  CentredOverlayScope,
} from './centred-overlay';
import {
  beginsOnBackdrop,
  dismissesOnBackdropPress,
  mayDismiss,
} from './dismissal';

/*
 * The web's centred modal, on Radix Dialog (`@radix-ui/react-dialog`): Root `open`/`onOpenChange`, Trigger,
 * Portal, Overlay, Content `onCloseAutoFocus`/`onEscapeKeyDown`/`onPointerDownOutside`, Title and Description.
 * Radix keeps focus inside, closes on Escape and hands focus back to the trigger; React Native views draw the rest.
 */
export function CentredModalRoot(props: CentredModalRootProps): ReactElement {
  return (
    <CentredModalProvider {...props}>
      <RadixDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
        {props.children}
      </RadixDialog.Root>
    </CentredModalProvider>
  );
}

// The caller's own element, which Radix takes focus back to on close; its press toggles the modal.
export function CentredModalTrigger(props: {
  children: TriggerElement;
}): ReactElement | null {
  const { open, onOpenChange } = useCentredModalState();

  if (!props.children) return null;

  return (
    <RadixDialog.Trigger asChild disabled={!!props.children.props.disabled}>
      {triggerChild(props.children, { onPress: () => onOpenChange(!open) })}
    </RadixDialog.Trigger>
  );
}

const scrimClass =
  'fixed inset-0 z-50 flex items-center justify-center p-2 web:[app-region:no-drag] web:animate-in web:fade-in-0 web:cursor-default web:*:cursor-auto';

const scrimMaterial = 'bg-scrim/60 web:backdrop-blur-md';

// The card over a scrim, centred on the window.
export function CentredModal(props: CentredModalFrameProps): ReactElement {
  return (
    <RadixDialog.Portal>
      <Scrim dismissible={props.dismissible} solid={props.solid}>
        <CentredOverlayScope>
          <CentredModalFrame
            {...props}
            className={cn(!props.solid && glassMaterialClass, props.className)}
          />
        </CentredOverlayScope>
      </Scrim>
    </RadixDialog.Portal>
  );
}

// A press on the bare scrim closes the modal, as Escape does, while it may be dismissed.
function Scrim(props: {
  dismissible?: boolean;
  solid?: boolean;
  children: ReactNode;
}): ReactElement {
  const press = useScrimPress(props.dismissible);

  return (
    <RadixDialog.Overlay
      className={cn(scrimClass, props.solid && scrimMaterial)}
    >
      {/* A click that crosses the card edge targets the endpoints' common ancestor. */}
      <Pressable
        className={cn('absolute inset-0', !props.solid && scrimMaterial)}
        {...press}
      />
      {props.children}
    </RadixDialog.Overlay>
  );
}

type ScrimPress = Pick<
  ComponentProps<typeof Pressable>,
  'onPointerDown' | 'onPress'
>;

// The dismiss target only takes a press that begins and ends on the scrim.
function useScrimPress(dismissible: boolean | undefined): ScrimPress {
  const { onOpenChange } = useCentredModalState();
  const began = useRef(false);

  return {
    onPointerDown: (pointer): void => {
      began.current = beginsOnBackdrop(pointer);
    },
    onPress: (press: GestureResponderEvent): void => {
      if (began.current && dismissesOnBackdropPress(press, dismissible))
        onOpenChange(false);
    },
  };
}

type ContentHandlers = Pick<
  RadixDialog.DialogContentProps,
  'onCloseAutoFocus' | 'onEscapeKeyDown' | 'onPointerDownOutside'
>;

function contentHandlers(props: CentredModalFrameProps): ContentHandlers {
  return {
    onCloseAutoFocus: props.onCloseAutoFocus,
    onEscapeKeyDown: (event) => {
      if (!mayDismiss(props.dismissible)) event.preventDefault();
    },
    // The scrim's own press decides, so a modal holding input stays open.
    onPointerDownOutside: (event) => event.preventDefault(),
  };
}

// A labelled scrim belongs inside Dialog.Content so it stays in the accessibility tree and focus trap.
export function CentredModalFrame(props: CentredModalFrameProps): ReactElement {
  const scrimLabel = mayDismiss(props.dismissible)
    ? props.scrimDismissLabel
    : undefined;

  return (
    <RadixDialog.Content
      {...contentHandlers(props)}
      {...{ [centredModalContentAttribute]: '' }}
      className={
        scrimLabel
          ? 'absolute inset-0 isolate grid place-items-center outline-none'
          : 'outline-none'
      }
    >
      <View
        className={props.className}
        accessibilityLabel={props.accessibilityLabel}
      >
        <ModalLabel label={props.label} />
        {props.children}
      </View>
      {scrimLabel && (
        <RadixDialog.Close
          aria-label={scrimLabel}
          className="absolute inset-0 -z-10 focus-visible:outline-2 focus-visible:-outline-offset-2"
        />
      )}
    </RadixDialog.Content>
  );
}

function ModalLabel(props: { label?: string }): ReactElement | null {
  if (!props.label) return null;

  return (
    <CentredModalTitle className="sr-only">{props.label}</CentredModalTitle>
  );
}
