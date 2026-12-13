import { IconButton, Text, TopAppBar } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import type { JSX } from 'react';
import { Host } from '#primitives/native/host';
import { usePrimitiveColor } from '#primitives/native/primitive-color';
import { NativeSymbol } from '../../../symbols/native-symbol';

interface MediaAppBarProps {
  title?: string;
  onClose: () => void;
}

// Compose owns the window insets at the top of an Android media dialog.
export function MediaAppBar({ title, onClose }: MediaAppBarProps): JSX.Element {
  const containerColor = usePrimitiveColor('text-scrim');
  const contentColor = usePrimitiveColor('text-ink-on-dark');

  return (
    <Host matchContents={{ vertical: true }}>
      <TopAppBar colors={{ containerColor, titleContentColor: contentColor }}>
        {title !== undefined && (
          <TopAppBar.Title>
            <Text maxLines={1}>{title}</Text>
          </TopAppBar.Title>
        )}
        <TopAppBar.Actions>
          <IconButton
            onClick={onClose}
            colors={{ contentColor }}
            modifiers={[semantics({ contentDescription: 'Close' })]}
          >
            <NativeSymbol name="close" />
          </IconButton>
        </TopAppBar.Actions>
      </TopAppBar>
    </Host>
  );
}
