import { productName } from '@repo/contracts/product-identity';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type * as React from 'react';
import { Platform } from 'react-native';

export interface AddressFieldProps {
  value: string;
  disabled?: boolean;
  onChangeText: (value: string) => void;
}

const addressHelp = 'Enter a Server name, IP address, or host:port.';

const footer =
  Platform.OS === 'web'
    ? addressHelp
    : `${addressHelp} Leave it blank to let ${productName} find the Server.`;

export function AddressField(props: AddressFieldProps): React.JSX.Element {
  return (
    <FieldGroup disabled={props.disabled}>
      <FieldGroup.Section footer={footer}>
        <FieldGroup.TextField
          title="Address"
          placeholder="studio-mac.local:4000"
          keyboardType="url"
          value={props.value}
          onChangeText={props.onChangeText}
        />
      </FieldGroup.Section>
    </FieldGroup>
  );
}
