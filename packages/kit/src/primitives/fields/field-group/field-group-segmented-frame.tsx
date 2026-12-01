import type { ReactElement, ReactNode } from 'react';
import { Host } from '#primitives/native/host';
import { FieldGroupContent } from './field-group-content';

export interface SegmentedFrameProps {
  measurement: ReactNode;
  control: ReactNode;
  menu?: ReactElement;
}

export function SegmentedFrame({
  measurement,
  control,
  menu,
}: SegmentedFrameProps): ReactElement {
  return (
    <FieldGroupContent>
      {measurement}
      {menu ? (
        <Host matchContents={{ vertical: true }} style={{ width: '100%' }}>
          {menu}
        </Host>
      ) : (
        control
      )}
    </FieldGroupContent>
  );
}
