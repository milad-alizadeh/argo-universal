import type { WireNode } from '@repo/contracts/plugins/wire';
import type { ReactNode } from 'react';
import {
  type PageOpening,
  PluginSessionRowProvider,
  useOpenPluginPage,
  usePluginPage,
  usePluginPageCalls,
  usePluginPageRoot,
} from '#features/plugins';
import {
  BoundedPluginTree,
  type OnPageCall,
} from '../../../lib/product/plugin-registry';

export function PluginCardPage({
  opening,
}: {
  opening: PageOpening;
}): ReactNode {
  return (
    <DrawnPluginPage
      root={usePluginPageRoot(opening)}
      pluginId={opening.pluginId}
      onPageCall={usePluginPageCalls(opening)}
    />
  );
}

/*
 * A card's full view, drawn for the Session while its Inspector tab or sheet is open, as the Plugin's own pages are.
 * The tab's frame is Argo's and draws at once; the page fills it when the Plugin answers (ADR-0025 lazy start).
 */
export function PluginTabPage({
  projectId,
  ...rest
}: Pick<PageOpening, 'pluginId' | 'path'> & {
  sessionId: string;
  projectId?: string;
}): ReactNode {
  if (projectId === undefined) return null;

  return <DrawnTabPage opening={{ ...rest, projectId }} />;
}

function DrawnTabPage({ opening }: { opening: PageOpening }): ReactNode {
  const { root, onPageCall } = usePluginPage(opening);

  return (
    <DrawnPluginPage {...{ root, onPageCall }} pluginId={opening.pluginId} />
  );
}

interface Drawn {
  root: WireNode | null;
  onPageCall: OnPageCall;
  pluginId: string;
}

// A page's tree once it has one, with the Plugin's links opening its pages.
function DrawnPluginPage({ root, pluginId, onPageCall }: Drawn): ReactNode {
  const openPage = useOpenPluginPage();

  if (!root) return null;

  return (
    <PluginSessionRowProvider onOpenPluginPage={openPage}>
      <BoundedPluginTree
        root={root}
        pluginId={pluginId}
        onOpenPage={(opened) => openPage(pluginId, opened)}
        onPageCall={onPageCall}
      />
    </PluginSessionRowProvider>
  );
}
