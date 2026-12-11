import { RNHostView } from '@expo/ui';
import { InsideHostContext } from '@repo/kit/primitives/native/host';
import type { JSX } from 'react';
import { View } from 'react-native';
import { ContextSection, type ContextSectionProps } from './context-section';

// ADR-0042 hosts this one Context card inside the native FieldGroup. Its actions start their own native Button hosts.
export function ContextField(props: ContextSectionProps): JSX.Element {
  return (
    <RNHostView matchContents={{ vertical: true }}>
      <View className="android:rounded-grouped android:bg-card android:px-4 android:py-2">
        <InsideHostContext.Provider value={false}>
          <ContextSection {...props} />
        </InsideHostContext.Provider>
      </View>
    </RNHostView>
  );
}
