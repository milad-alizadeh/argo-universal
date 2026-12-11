import { useDeferredValue } from 'react';
import type * as React from 'react';
import {
  DraftPage,
  type PageOpening,
  PluginSessionRowProvider,
  useOpenPluginPage,
  usePluginLookup,
  usePluginPage,
} from '#features/plugins';
import type { OpenPluginPage } from '../../../lib/product/plugin-actions';
import { PluginSymbolContext } from '../../../lib/product/plugin-registry';
import { PluginDetailView } from './plugin-detail-view';

type PageViewProps = PageOpening & {
  title: string;
  onOpenPage: OpenPluginPage;
  onBack: (() => void) | null;
};

/*
 * A Loader page (ADR-0050), drawn by the App's registry from the Plugin tree its address answers. It
 * hides how trees are kept and asked for again, and how a Component event's Page state change or
 * Operation call is carried out.
 */
export function PluginPageDetailView(props: PageViewProps): React.ReactNode {
  const { pluginId, path, projectId, sessionId } = props;
  const key = JSON.stringify([pluginId, path, projectId, sessionId]);

  return <OpenedPage key={key} {...props} />;
}

function OpenedPage(props: PageViewProps): React.ReactNode {
  const { title, onOpenPage, onBack, ...opening } = props;
  const { root, onPageCall, loadingTree, error } = usePluginPage(opening);

  // Let the destination paint its loading state even when its first tree is already cached.
  const deferredRoot = useDeferredValue(root, null);

  return (
    <PluginSymbol pluginId={opening.pluginId}>
      <DraftPage opening={opening} error={error}>
        {(draft) => (
          <PluginDetailView
            title={title}
            root={draft.frame ?? deferredRoot}
            callbacks={{
              onOpenPage,
              onPageCall,
              pluginId: opening.pluginId,
              draft: draft.tree,
            }}
            {...{ onBack, loadingTree }}
          />
        )}
      </DraftPage>
    </PluginSymbol>
  );
}

// The Plugin's own icon, for a sign-in on its page that sends no mark of its own, and the page's kit Session rows.
function PluginSymbol(props: {
  pluginId: string;
  children: React.ReactNode;
}): React.ReactNode {
  const symbol = usePluginLookup()(props.pluginId).icon;

  return (
    <PluginSessionRowProvider onOpenPluginPage={useOpenPluginPage()}>
      <PluginSymbolContext value={symbol}>{props.children}</PluginSymbolContext>
    </PluginSessionRowProvider>
  );
}
