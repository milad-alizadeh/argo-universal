import type { SessionInfo } from '@repo/contracts';
import { Spin } from '@repo/kit/spin';
import { useIconBox } from '@repo/kit/symbols/icon-size';
import { useReducedMotionNow } from '@repo/kit/use-reduced-motion-now';
import type * as React from 'react';
import { AgentLogo } from '#features/agents';

interface SessionLogoProps {
  logo: string;
  size: 'sm' | 'md';
  status: SessionInfo['status'];
}

/*
 * A running Session's logo turns; under Reduce Motion it holds still, as the shimmer and the retry arrow do. The turn
 * is drawn natively and stops while the list is covered or the App is in the background, so a list of running
 * Sessions costs no work per frame (a worklet that set the rotation each frame heated phones).
 */
export function SessionLogo(props: SessionLogoProps): React.JSX.Element {
  const reducedMotion = useReducedMotionNow();

  return (
    <Spin
      spinning={props.status === 'running' && !reducedMotion}
      style={useIconBox(props.size)}
    >
      <AgentLogo
        logo={props.logo}
        label="Agent"
        size={props.size}
        testID="session-logo"
      />
    </Spin>
  );
}
