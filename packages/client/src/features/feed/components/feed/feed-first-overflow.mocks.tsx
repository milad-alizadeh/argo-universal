import { Button } from '@repo/kit/primitives/actions/button';
import type * as React from 'react';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { recordedAgentMessage } from '../../../../lib/product/feed-message.mocks';
import type { FeedView } from '../../view/feed-view';
import { toFeedView } from '../../view/to-feed-view';
import { liveHeaderNow, workingHeader } from '../live-header/live-header.mocks';
import { Feed } from './feed';
import { longSnapshot } from './feed.mocks';
import { feedArgs } from './paged-feed.mocks';

export const replayParagraph = (index: number): string =>
  `Paragraph ${index} of it.`;

const agent = recordedAgentMessage('agent-1', 'edit-and-command');

const paragraphInterval = 1000;

// A fixed viewport lets the same answer cross the scroll threshold after several updates.
const replayViewport = { height: 590 };

function replayView(count: number): FeedView {
  const text = Array.from({ length: count }, (_unused, index) =>
    replayParagraph(index),
  ).join('\n\n');

  return toFeedView(
    [
      {
        ...agent,
        revision: longSnapshot.maxRevision + count,
        state: 'open',
        content: [{ type: 'text', text }],
      },
    ],
    longSnapshot,
  );
}

export function FirstOverflowReplayFeed({
  initialParagraphs = 1,
}: {
  initialParagraphs?: number;
}): React.JSX.Element {
  const [count, setCount] = useState(initialParagraphs);
  const [playing, setPlaying] = useState(false);

  const append = (): void => setCount((current) => current + 1);
  const toggle = (): void => setPlaying((current) => !current);

  useEffect(() => {
    if (!playing) return;

    const timer = setInterval(
      () => setCount((current) => current + 1),
      paragraphInterval,
    );

    return (): void => clearInterval(timer);
  }, [playing]);

  return (
    <View className="min-h-0 flex-1">
      <View className="flex-row gap-2 px-4">
        <Button label="Append paragraph" onPress={append} />
        <Button
          label={playing ? 'Pause stream' : 'Play stream'}
          onPress={toggle}
        />
      </View>
      <View className="min-h-0 shrink" style={replayViewport}>
        <Feed
          {...feedArgs}
          items={replayView(count).items}
          liveHeader={workingHeader}
          now={liveHeaderNow}
        />
      </View>
    </View>
  );
}
