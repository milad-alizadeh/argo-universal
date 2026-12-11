import { IconButtonMenu } from '@repo/kit/primitives/actions/icon-button';
import type * as React from 'react';
import { ComposerActionsSheet } from './composer-actions-sheet';
import { attachMenuActions } from './composer-attach-choices';
import type { AttachLayout } from './composer-toolbar-types';
import { usesPhoneComposer } from './phone-composer';

// The iPhone groups attachments and Permission in a sheet. Other native layouts keep the system menu.
export function ComposerAttachMenu(layout: AttachLayout): React.JSX.Element {
  if (usesPhoneComposer(layout.wide))
    return <ComposerActionsSheet {...layout} />;

  return (
    <IconButtonMenu
      icon="add"
      variant="secondary"
      size="sm"
      accessibilityLabel="Attach"
      disabled={layout.inactive}
      actions={attachMenuActions(layout)}
    />
  );
}
