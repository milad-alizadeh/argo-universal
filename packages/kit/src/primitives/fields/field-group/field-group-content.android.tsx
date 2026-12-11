import type { ReactElement } from 'react';
import { RowListItem } from '../field-row/field-row-list-item.android';
import type { FieldGroupContentProps } from './field-group-content';
import { FieldGroupContent as HostedContent } from './field-group-content.native';

export function FieldGroupContent(props: FieldGroupContentProps): ReactElement {
  return <RowListItem title="" headline={<HostedContent {...props} />} />;
}
