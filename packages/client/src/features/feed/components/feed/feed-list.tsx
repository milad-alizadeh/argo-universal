import type { LegendListRef } from '@legendapp/list/react-native';
import { OrbContinuity } from '@repo/kit/primitives/status/orb';
import type * as React from 'react';
import { useRef } from 'react';
import { View } from 'react-native';
import type { FeedEntry } from './feed-entry';
import { JumpToLatestWhenAway } from './feed-overlays';
import type { EntryDrawing } from './feed-row';
import { FeedScroll } from './feed-scroll';
import { LiveHeaderMeasurement } from './live-header-row';
import {
  useFeedScrollPosition,
  useReportsAtEnd,
} from './use-feed-scroll-position';

const fillShrinkable = { flex: 1, minHeight: 0 };

export interface FeedListProps extends EntryDrawing {
  sessionId?: string;
  entries: FeedEntry[];
  // The newest row's key, so a row arriving while the reader is away marks Jump to latest.
  newestKey: string;
  loadingOlder: boolean;
  onStartReached: () => void;
  onAtEndChange?: (atEnd: boolean) => void;
  // The Feed opens on the first row and pins no prompt, for a Feed read without a Composer.
  opensAtStart?: boolean;
}

// The running Turn's Orb moves between the live header's row and a Tool call group's header; one drawing for the Feed keeps it going across them.
export function FeedList(props: FeedListProps): React.JSX.Element {
  const list = useRef<LegendListRef>(null);
  const position = useFeedScrollPosition(list, props);
  useReportsAtEnd(position.atEnd, props.onAtEndChange);

  return (
    <View style={fillShrinkable} className="web:select-text">
      <OrbContinuity>
        <LiveHeaderMeasurement>
          <FeedScroll
            list={list}
            entries={props.entries}
            opening={position.opening}
            atEnd={position.atEnd}
            sessionId={props.sessionId}
            opensAtStart={props.opensAtStart}
            loadingOlder={props.loadingOlder}
            onStartReached={props.onStartReached}
            imageUrl={props.imageUrl}
            now={props.now}
            onOpenSubagent={props.onOpenSubagent}
          />
        </LiveHeaderMeasurement>
      </OrbContinuity>
      <JumpToLatestWhenAway
        list={list}
        newestKey={props.newestKey}
        newestKeyWhenLeftEnd={position.newestKeyWhenLeftEnd}
      />
    </View>
  );
}
