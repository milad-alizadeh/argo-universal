import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { Composer, type ComposerProps } from '#features/composer';
import {
  SessionAccountPill,
  SessionCallout,
  StoppedTurnCallout,
} from '#features/sessions';
import { filledClass, useSessionFill } from '#lib/product/session-fill';
import { composerUnderQuestion } from './composer-under-question';
import type { OpenSessionViewProps } from './session-detail-view';

function composerCallout({
  callout,
  stoppedTurn,
}: Pick<OpenSessionViewProps, 'callout' | 'stoppedTurn'>): React.ReactNode {
  if (callout) return <SessionCallout {...callout} />;

  return stoppedTurn && <StoppedTurnCallout {...stoppedTurn} />;
}

type SessionComposerProps = Pick<
  OpenSessionViewProps,
  'elicitation' | 'composer' | 'callout' | 'stoppedTurn' | 'earlierAccount'
> & { changes?: ComposerProps['changes'] };

export function SessionComposer(
  props: SessionComposerProps,
): React.JSX.Element {
  const filled = useSessionFill().filled;

  return (
    // As wide as the Feed: the SessionColumn around it sets the width.
    <View className={cn('w-full items-center', filled && filledClass)}>
      {props.earlierAccount && (
        <SessionAccountPill account={props.earlierAccount} />
      )}
      <Composer
        {...composerUnderQuestion(props.composer, props.elicitation)}
        changes={props.changes}
        callout={composerCallout(props)}
      />
    </View>
  );
}
