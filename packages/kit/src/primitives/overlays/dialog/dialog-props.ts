import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { TriggerElement } from '#primitives/overlays/open-state';
import type { KitProps } from '../../kit-props';

export type DialogProps = KitProps<'Dialog'>;

// The caller's own pressable element, which opens the dialog.
export type DialogTriggerProps = {
  children: TriggerElement;
};

// Only what both the centred dialog and the narrow window's sheet honour.
export type DialogContentProps = {
  className?: string;
  // Names a dialog that has no DialogTitle of its own.
  accessibilityLabel?: string;
  // False while the content holds unsaved input: only its own actions close it.
  dismissible?: boolean;
  showClose?: boolean;
  // A centred dialog's width: `sm` for short forms and `lg` for wider forms; `fit` hugs its content edge to edge, as a picture.
  size?: 'sm' | 'md' | 'lg' | 'fit';
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
};

export type DialogTextProps = {
  className?: string;
  children?: ReactNode;
};

export interface DialogRegionProps {
  hostName?: string;
  label: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
  bottomInset?: number;
}

export type DialogSheetProps = {
  label?: string;
  dismissible?: boolean;
  // The sheet's whole content is one FieldGroup, which scrolls itself.
  fields?: boolean;
  // Pinned under the page, in view at any height.
  footer?: ReactNode;
  children: ReactNode;
};

// A form: a heading over FieldGroup sections, its actions outside the group (ADR-0042).
export type DialogFormProps = Omit<DialogContentProps, 'accessibilityLabel'> & {
  // Names the dialog and heads the form.
  title: string;
  description?: string;
  // The compact form hands its title to the Sheet's screen header.
  sheetHeader?: boolean;
  // The sections of a tall centred form can scroll between the heading and its pinned actions.
  scrolls?: boolean;
  // The actions, and a failure's message above them: under the sections on a centred dialog, pinned below them on a sheet.
  footer?: ReactNode;
};

export type DialogRootProps = DialogProps & {
  className?: string;
  style?: StyleProp<ViewStyle>;
};
