import { Button } from '@repo/kit/primitives/actions/button';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { NoticeMessage } from '../feed-notice/notice-message';

export interface LimitReachedNoticeProps {
  // The Session's Agent, such as "Claude".
  agentName: string;
  // The spent limit, such as "5-hour limit".
  limitLabel?: string;
  // "Resets in 2h 14m".
  resets?: string;
  // The Agent the Handoff dialog would open on, when another one has credit.
  suggested?: { id: string; name: string };
  // Opens the Handoff dialog, on the Agent given or on its own choice.
  onHandoff: (agent?: string) => void;
}

const noticeTitle = ({
  agentName,
  limitLabel,
}: LimitReachedNoticeProps): string =>
  limitLabel
    ? `${agentName}'s ${limitLabel.toLowerCase()} is reached`
    : `${agentName}'s usage limit is reached`;

const noticeDescription = ({ resets }: LimitReachedNoticeProps): string =>
  resets
    ? `It ${resets.toLowerCase()}. Wait, or continue on another Agent.`
    : 'Wait for it to reset, or continue on another Agent.';

/*
 * The Feed's last row while the Session's Agent is out of credit: what is spent, when it resets, and the way on to
 * another Agent. It is drawn from the Agent's Usage limits, so it goes when the limit resets.
 */
export function LimitReachedNotice(
  props: LimitReachedNoticeProps,
): ReactElement {
  const { suggested, onHandoff } = props;

  return (
    <View className="gap-2.5">
      <NoticeMessage
        severity="warning"
        title={noticeTitle(props)}
        description={noticeDescription(props)}
      />
      <View className="flex-row flex-wrap gap-2 pl-6">
        {suggested && (
          <Button
            size="sm"
            label={`Continue with ${suggested.name}`}
            onPress={() => onHandoff(suggested.id)}
          />
        )}
        <Button
          size="sm"
          variant="secondary"
          label={suggested ? 'Other Agent…' : 'Choose an Agent…'}
          onPress={() => onHandoff()}
        />
      </View>
    </View>
  );
}
