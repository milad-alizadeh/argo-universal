import type * as React from 'react';
import { ChangesPill, hasChanges } from '#features/changes';
import { Feed, type FeedProps } from '#features/feed';
import { FeedSessionRowProvider, useOpenPluginPage } from '#features/plugins';
import type { SessionPanels } from '#features/sessions';
import { ComposerPillLayer } from '#lib/product/composer-pill-layer';
import { summaryOf } from './sections/changes-facts';
import type { OpenSessionViewProps } from './session-detail-view';

// Nothing without a Composer, or while the Checkout has no changes.
const changesPill = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
): React.ReactNode => {
  const summary = summaryOf(props);

  if (props.archived || !hasChanges(summary)) return null;

  return (
    <ChangesPill summary={summary} onPress={() => panels.select('changes')} />
  );
};

// The Feed, with each Session its Agent started drawn as the Sessions list's own row.
function SessionFeed(props: FeedProps): React.JSX.Element {
  return (
    <FeedSessionRowProvider onOpenPluginPage={useOpenPluginPage()}>
      <Feed {...props} />
    </FeedSessionRowProvider>
  );
}

// The Feed, with the Composer's Changes pill laid over its end: it opens the Inspector's Changes tab, or on a phone the Changes sheet.
export const sessionFeed = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
  wide: boolean,
): React.JSX.Element => (
  <ComposerPillLayer pill={wide ? changesPill(props, panels) : null}>
    <SessionFeed {...props.feed} />
  </ComposerPillLayer>
);

export const phoneChangesPill = (
  props: OpenSessionViewProps,
  panels: SessionPanels,
  wide: boolean,
): React.ReactNode => (wide ? null : changesPill(props, panels));
