import { RNHostView } from '@expo/ui';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { InsideHostContext } from '#primitives/native/host';
import type { FieldGroupContentProps } from './field-group-content';

export function FieldGroupContent({
  children,
}: FieldGroupContentProps): ReactElement {
  return (
    <RNHostView matchContents={{ vertical: true }}>
      <View>
        <InsideHostContext.Provider value={false}>
          {children}
        </InsideHostContext.Provider>
      </View>
    </RNHostView>
  );
}
