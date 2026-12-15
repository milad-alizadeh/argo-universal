import type { TrayEntryPlace } from '@repo/kit/primitives/status/pill';
import type * as React from 'react';
import { ChangesEntry, hasChanges } from '#features/changes';
import { Feed } from '#features/feed';
import type { SessionPanels } from '#features/sessions';
import { summaryOf } from './sections/changes-facts';
import type { OpenSessionViewProps } from './session-detail-view';

/*
 * The Checkout's changes, for the Composer's tray to place. Nothing without a Composer, or while the Checkout has
 * no changes. A wide window opens the Inspector's Changes tab; a phone opens the Changes sheet.
 */
export const sessionChanges = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
): ((place: TrayEntryPlace) => React.ReactNode) | undefined => {
  const summary = summaryOf(props);

  if (props.archived || !hasChanges(summary)) return undefined;

  return (place) => (
    <ChangesEntry
      summary={summary}
      place={place}
      onPress={() => panels.select('changes')}
    />
  );
};

export const sessionFeed = (props: OpenSessionViewProps): React.JSX.Element => (
  <Feed {...props.feed} />
);
