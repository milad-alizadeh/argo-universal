import type { JSX, ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { MediaFrame } from './media-frame';

interface MediaModalProps {
  open: boolean;
  onClose: () => void;
  onShow?: () => void;
  label?: string;
  children: ReactNode;
}

export function MediaModal({
  open,
  label,
  onClose,
  onShow,
  children,
}: MediaModalProps): JSX.Element {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onShow={onShow}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        role="dialog"
        aria-modal
        aria-label={label}
        className="flex-1 bg-scrim"
        onAccessibilityEscape={onClose}
      >
        {open && <MediaFrame onClose={onClose}>{children}</MediaFrame>}
      </View>
    </Modal>
  );
}
