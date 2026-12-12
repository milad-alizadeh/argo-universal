import { Text, type Tone } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import type { ReactNode } from 'react';
import type { FileDiff } from '../../view/file-diff';

interface ChangeCountProps {
  count: number;
  compact?: boolean;
  tone: Tone;
  children: ReactNode;
}

function ChangeCount(props: ChangeCountProps): React.JSX.Element | null {
  if (props.count <= 0) return null;

  return (
    <Text
      selectable={false}
      role={props.compact ? 'code' : 'badge'}
      tone={props.tone}
    >
      {props.children}
    </Text>
  );
}

// A file's added and removed line counts; a count of zero is left out.
type Counted = Pick<FileDiff, 'added' | 'removed'>;

export function ChangeCounts({
  file,
  compact,
}: {
  file: Counted;
  compact?: boolean;
}): ReactNode {
  return (
    <>
      <ChangeCount compact={compact} count={file.added} tone="success">
        +{file.added}
      </ChangeCount>
      <ChangeCount compact={compact} count={file.removed} tone="danger">
        {`−${file.removed}`}
      </ChangeCount>
    </>
  );
}
