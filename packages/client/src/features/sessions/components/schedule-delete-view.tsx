import { Button } from '@repo/kit/primitives/actions/button';
import {
  DialogCancel,
  DialogFooter,
  DialogForm,
} from '@repo/kit/primitives/overlays/dialog';
import type { ReactElement } from 'react';

export function ScheduleDeleteView({
  name,
  saving,
  onDelete,
}: {
  name: string;
  saving: boolean;
  onDelete: () => void;
}): ReactElement {
  return (
    <DialogForm
      title="Delete Schedule"
      description={`Delete “${name}”? Its Session stays available in Sessions.`}
      dismissible={!saving}
      showClose={!saving}
      footer={
        <DialogFooter>
          <DialogCancel label="Cancel" disabled={saving} />
          <Button
            label="Delete Schedule"
            variant="danger"
            loading={saving}
            onPress={onDelete}
          />
        </DialogFooter>
      }
    >
      {null}
    </DialogForm>
  );
}
