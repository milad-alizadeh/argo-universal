import { defineRule } from '@oxlint/plugins';
import type { ESTree, Visitor } from '@oxlint/plugins';
import { stringValue } from './syntax.ts';

/*
 * Each kit loader may import only its own renderer, after `WithSkiaWeb` initializes CanvasKit. The phone's video player
 * loads the hosted player alone, so a build without react-native-webview still plays the Server's videos (#2794).
 */
const deferredLoaders = new Map([
  [
    '/packages/kit/src/primitives/visual/canvas/canvas-loader.web.tsx',
    './canvas-renderer',
  ],
  [
    '/packages/kit/src/primitives/visual/chart/chart-loader.web.tsx',
    './chart-renderer',
  ],
  [
    '/packages/kit/src/primitives/status/orb/orb-loader.web.tsx',
    './orb-renderer',
  ],
  [
    '/packages/client/src/features/feed/components/feed-media/open-video.native.tsx',
    './hosted-player',
  ],
]);

function isDeferredLoaderImport(
  filename: string,
  node: ESTree.ImportExpression,
): boolean {
  const path = filename.replaceAll('\\', '/');
  const loader = [...deferredLoaders.keys()].find((key) => path.endsWith(key));

  return (
    loader !== undefined &&
    node.source.type === 'Literal' &&
    stringValue(node.source) === deferredLoaders.get(loader)
  );
}

export const staticImports = defineRule({
  meta: {
    type: 'problem',
    messages: {
      staticImports:
        'Use a top-level static import or import type declaration.',
    },
  },
  create: (context): Visitor => ({
    ImportExpression: (node): void => {
      // ADR-0017 permits only each named loader's own deferred module.
      if (isDeferredLoaderImport(context.filename, node)) return;
      context.report({ node, messageId: 'staticImports' });
    },
    TSImportType: (node): void =>
      context.report({ node, messageId: 'staticImports' }),
  }),
});
