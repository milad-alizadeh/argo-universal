import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { View } from 'react-native';
import { Composer } from '#features/composer';
import {
  ScreenShareCallout,
  SessionCallout,
  StoppedTurnCallout,
} from '#features/sessions';
import { filledClass, useSessionFill } from '#lib/product/session-fill';
import { composerUnderQuestion } from './composer-under-question';
import type { OpenSessionViewProps } from './session-detail-view';

function sessionCallout({
  callout,
  stoppedTurn,
}: Pick<OpenSessionViewProps, 'callout' | 'stoppedTurn'>): React.ReactNode {
  if (callout) return <SessionCallout {...callout} />;

  return stoppedTurn && <StoppedTurnCallout {...stoppedTurn} />;
}

// A running Screen share always shows, above any other callout, so the person can see it and stop it.
function composerCallout(
  props: Pick<OpenSessionViewProps, 'callout' | 'stoppedTurn' | 'composer'>,
): React.ReactNode {
  const share = props.composer.screenShare;
  const other = sessionCallout(props);

  if (!share?.sharing) return other;

  return (
    <>
      <ScreenShareCallout onStop={share.onStop} />
      {other}
    </>
  );
}

type SessionComposerProps = Pick<
  OpenSessionViewProps,
  'elicitation' | 'composer' | 'callout' | 'stoppedTurn'
> & { phonePill?: React.ReactNode };

export function SessionComposer(
  props: SessionComposerProps,
): React.JSX.Element {
  const filled = useSessionFill().filled;

  return (
    // As wide as the Feed: the SessionColumn around it sets the width.
    <View className={cn('w-full items-center', filled && filledClass)}>
      <Composer
        {...composerUnderQuestion(props.composer, props.elicitation)}
        phonePill={props.phonePill}
        callout={composerCallout(props)}
      />
    </View>
  );
}
