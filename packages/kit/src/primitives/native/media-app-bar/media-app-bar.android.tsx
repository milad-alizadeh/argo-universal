import { IconButton, TopAppBar } from '@expo/ui/jetpack-compose';
import { semantics } from '@expo/ui/jetpack-compose/modifiers';
import type { JSX } from 'react';
import { Host } from '#primitives/native/host';
import { usePrimitiveColor } from '#primitives/native/primitive-color';
import { NativeSymbol } from '../../../symbols/native-symbol';

// Compose owns the window insets at the top of an Android media dialog.
export function MediaAppBar({ onClose }: { onClose: () => void }): JSX.Element {
  const containerColor = usePrimitiveColor('text-scrim');
  const contentColor = usePrimitiveColor('text-ink-on-dark');

  return (
    <Host matchContents={{ vertical: true }}>
      <TopAppBar colors={{ containerColor }}>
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
