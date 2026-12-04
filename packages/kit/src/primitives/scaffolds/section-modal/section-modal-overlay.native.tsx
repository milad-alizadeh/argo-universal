import type { ComponentProps, ReactElement } from 'react';
import { Modal, Pressable } from 'react-native';
import { LiquidGlass } from '#primitives/content/liquid-glass';
import {
  CentredModalFrame,
  CentredOverlayScope,
  useCentredModalState,
} from '#primitives/overlays/centred-overlay';

type OverlayProps = ComponentProps<typeof CentredModalFrame>;

// A native Modal gives the card the whole window and keeps the stack's Navigation context.
export function SectionModalOverlay({
  scrimDismissLabel,
  className,
  children,
  ...props
}: OverlayProps): ReactElement {
  const { open, onOpenChange } = useCentredModalState();
  const dismiss = (): void => onOpenChange(false);

  return (
    <Modal
      transparent
      visible={open}
      onRequestClose={dismiss}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <CentredOverlayScope>
        <CentredModalFrame
          {...props}
          className="flex-1 items-center justify-center"
        >
          <Pressable
            accessibilityLabel={scrimDismissLabel}
            accessibilityRole="button"
            className="absolute inset-0 bg-scrim/50"
            onAccessibilityTap={dismiss}
            onPress={dismiss}
          />
          <LiquidGlass corners="container" className={className}>
            {children}
          </LiquidGlass>
        </CentredModalFrame>
      </CentredOverlayScope>
    </Modal>
  );
}
