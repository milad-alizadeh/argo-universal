import type { JSX, ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { MediaFrame, type MediaFrameProps } from './media-frame';

interface MediaModalProps extends Pick<MediaFrameProps, 'title' | 'barHidden'> {
  open: boolean;
  onClose: () => void;
  onShow?: () => void;
  label?: string;
  children: ReactNode;
}

export function MediaModal({
  open,
  label,
  title,
  barHidden,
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
        {open && (
          <MediaFrame title={title} barHidden={barHidden} onClose={onClose}>
            {children}
          </MediaFrame>
        )}
      </View>
    </Modal>
  );
}
