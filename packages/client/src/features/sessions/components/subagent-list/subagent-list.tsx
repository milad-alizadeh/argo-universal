import { SizeClass } from '@repo/kit/size-class/size-class';
import { useClock } from '@repo/kit/use-clock';
import type { JSX } from 'react';
import { Platform } from 'react-native';
import { PhoneSubagentList } from './subagent-list-phone';
import {
  agentEntries,
  entryIsActive,
  type SubagentListProps,
} from './subagent-list-types';
import { WideSubagentList } from './subagent-list-wide';

export type { SubagentListProps } from './subagent-list-types';

export function SubagentList(props: SubagentListProps): JSX.Element | null {
  const entries = agentEntries(props);
  const now = useClock(entries.some(entryIsActive), props.now);

  if (entries.length === 0) return null;

  if (Platform.OS !== 'web') return <PhoneSubagentList {...props} now={now} />;

  return (
    <SizeClass
      compact={<PhoneSubagentList {...props} now={now} />}
      wide={<WideSubagentList {...props} now={now} />}
    />
  );
}
