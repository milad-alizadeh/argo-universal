import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type { ReactElement } from 'react';
import { removeProjectCopy } from '#features/settings';

// The row asks first: the page draws the alert, and offers nothing to press until it can remove the Project.
export const removeSection = (onRemove?: () => void): ReactElement => (
  <FieldGroup.Section footer={removeProjectCopy.message}>
    <FieldGroup.Link
      title="Remove Project"
      action
      destructive
      disabled={!onRemove}
      onPress={onRemove ?? ignorePress}
    />
  </FieldGroup.Section>
);

function ignorePress(): void {}
