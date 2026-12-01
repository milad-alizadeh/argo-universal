import { Text } from '@repo/kit/primitives/content/text';
import type { ListItemProps } from '@repo/kit/primitives/lists/list-item';
import type * as React from 'react';
import { View } from 'react-native';
import {
  type CalledRowProps,
  SessionRowCallMark,
  type SessionRowCall,
} from './session-row-call';
import { quietAge, type SessionRowProps } from './session-row-props';
import { rowStatus } from './session-row-status';

type RegularEnds = Pick<ListItemProps, 'trailing' | 'titleEnd'>;

export const endParts = (
  detail: React.ReactNode,
  status: React.ReactNode,
): React.ReactNode =>
  [detail, status].some((part) => part !== undefined) ? (
    <View className="flex-row items-center gap-1.5">
      {detail}
      {status}
    </View>
  ) : undefined;

// A row's time in its detail style: a phone row's title end, or a Compact row's detail.
export const timeOf = (age: string | undefined): React.ReactNode =>
  age === undefined ? undefined : <Text role="row-detail">{age}</Text>;

const sidebarTimeOf = (age: string | undefined): React.ReactNode =>
  age === undefined ? undefined : (
    <Text role="secondary" tone="muted">
      {age}
    </Text>
  );

// A row ends its title line on the time, while the Session is quiet, then its status: the progress pie or the dot.
const statusEnds = (props: SessionRowProps, sidebar: boolean): RegularEnds => {
  const dot = rowStatus(props.session);

  return sidebar
    ? { trailing: endParts(sidebarTimeOf(quietAge(props)), dot) }
    : { titleEnd: endParts(timeOf(quietAge(props)), dot) };
};

// While a Conversation is attached, its mark ends the title line in place of the status dot and the time.
const callEnds = (call: SessionRowCall, sidebar: boolean): RegularEnds => {
  const mark = <SessionRowCallMark call={call} />;

  return sidebar ? { trailing: mark } : { titleEnd: mark };
};

export const regularEnds = (
  props: SessionRowProps & CalledRowProps,
  sidebar: boolean,
): RegularEnds =>
  props.call ? callEnds(props.call, sidebar) : statusEnds(props, sidebar);
