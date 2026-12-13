import type { JSX, ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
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
      {/* A Modal is its own native root, so its gestures need their own Gesture Handler root. */}
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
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
      </GestureHandlerRootView>
    </Modal>
  );
}
