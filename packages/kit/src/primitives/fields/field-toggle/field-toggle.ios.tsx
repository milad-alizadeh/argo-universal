import { Toggle } from '@expo/ui/swift-ui';
import { disabled } from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { RowTitle } from '#primitives/fields/field-row';
import type { FieldGroupKitProps } from '../../kit-props';

// SwiftUI's Toggle, as Expo UI's universal Switch draws it, with the row's title and leading icon as its label.
export function FieldToggle(
  props: FieldGroupKitProps<'FieldGroup.Toggle'>,
): ReactElement {
  return (
    <Toggle
      isOn={props.value}
      onIsOnChange={props.onValueChange}
      modifiers={[disabled(props.disabled ?? false)]}
    >
      <RowTitle title={props.title} leading={props.leading} />
    </Toggle>
  );
}
