import type { LegendListRef } from '@legendapp/list/react-native';
import { IconSizeProvider } from '@repo/kit/primitives/content/icon';
import { OrbContinuity } from '@repo/kit/primitives/status/orb';
import type * as React from 'react';
import { useRef } from 'react';
import { View } from 'react-native';
import { FeedGrowthContext } from '../feed-growth-context';
import type { FeedEntry } from './feed-entry';
import { JumpToLatestWhenAway } from './feed-overlays';
import type { EntryDrawing } from './feed-row';
import { FeedScroll, type FeedScrollProps } from './feed-scroll';
import { LiveHeaderMeasurement } from './live-header-row';
import { useFeedGrowth } from './use-feed-growth';
import {
  type FeedScrollPosition,
  useFeedScrollPosition,
  useReportsAtEnd,
} from './use-feed-scroll-position';

const fillShrinkable = { flex: 1, minHeight: 0 };

export interface FeedListProps extends EntryDrawing {
  sessionId?: string;
  entries: FeedEntry[];
  // The newest row's key, so a row arriving while the reader is away marks Jump to latest.
  newestKey: string;
  turnRunning: boolean;
  conversationActive?: boolean;
  loadingOlder: boolean;
  hasOlder?: boolean;
  historyCursor?: number | null;
  onStartReached: () => void;
  onAtEndChange?: (atEnd: boolean) => void;
  // The Feed opens on the first row and pins no prompt, for a Feed read without a Composer.
  opensAtStart?: boolean;
}

// The running Turn's Orb moves between the live header's row and a Tool call group's header; one drawing for the Feed keeps it going across them.
function FeedBody(scroll: FeedScrollProps): React.JSX.Element {
  const feedGrowth = useFeedGrowth(scroll.list);

  return (
    <FeedGrowthContext.Provider value={feedGrowth}>
      <IconSizeProvider phoneSize="md">
        <OrbContinuity>
          <LiveHeaderMeasurement>
            <FeedScroll {...scroll} />
          </LiveHeaderMeasurement>
        </OrbContinuity>
      </IconSizeProvider>
    </FeedGrowthContext.Provider>
  );
}

export function FeedList(props: FeedListProps): React.JSX.Element {
  const list = useRef<LegendListRef>(null);
  const position = useFeedScrollPosition(list, props);
  useReportsAtEnd(position.atEnd, props.onAtEndChange);
  const shared = { list, ...props, ...position };

  return <FeedBodyLayout {...shared} />;
}

type FeedBodyLayoutProps = FeedScrollProps &
  Pick<FeedScrollPosition, 'cancelRestore' | 'newestKeyWhenLeftEnd'> & {
    newestKey: string;
  };

function FeedBodyLayout(shared: FeedBodyLayoutProps): React.JSX.Element {
  return (
    <View
      style={fillShrinkable}
      className="web:select-text"
      onTouchStart={shared.cancelRestore}
    >
      <FeedBody {...shared} />
      <JumpToLatestWhenAway {...shared} />
    </View>
  );
}
