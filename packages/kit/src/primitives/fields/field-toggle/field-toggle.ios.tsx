import { Switch } from '@expo/ui';
import { Toggle } from '@expo/ui/swift-ui';
import { disabled } from '@expo/ui/swift-ui/modifiers';
import type { ReactElement } from 'react';
import { RowTitle } from '#primitives/fields/field-row';
import type { FieldGroupKitProps } from '../../kit-props';

type Props = FieldGroupKitProps<'FieldGroup.Toggle'>;

// Expo UI's universal Switch takes its label as text only, so a row with an icon draws the SwiftUI Toggle under it.
export function FieldToggle(props: Props): ReactElement {
  return props.leading ? (
    <IconToggle {...props} />
  ) : (
    <Switch
      label={props.title}
      value={props.value}
      onValueChange={props.onValueChange}
      disabled={props.disabled}
    />
  );
}

function IconToggle(props: Props): ReactElement {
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
