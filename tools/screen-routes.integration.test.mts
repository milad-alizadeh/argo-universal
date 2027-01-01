import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from '@babel/parser';
import {
  traverseFast,
  type ReturnStatement,
  type Statement,
} from '@babel/types';
import { expect, it } from 'vitest';

const app = join(import.meta.dirname, '../apps/universal-app/src/app');

/*
 * ADR-0009: routes delegate to connected screens. Only these audited entries
 * can stand in for the kit Screen. A new name ending in Screen isn't proof.
 */
const clientScreens = new Set([
  'AccountDetailScreen',
  'AccountListScreen',
  'AddServerScreen',
  'AgentAccessDetailScreen',
  'AgentDetailScreen',
  'AgentListScreen',
  'ComposerDetailScreen',
  'ConnectionDetailScreen',
  'ConversationDetailScreen',
  'DeviceListScreen',
  'McpServerDetailScreen',
  'McpServerListScreen',
  'NotFoundScreen',
  'NotificationsDetailScreen',
  'PluginListScreen',
  'PluginSettingsDetailScreen',
  'PluginSignInDetailScreen',
  'ProjectDetailScreen',
  'ProjectListScreen',
  'ProjectNewScreen',
  'ScheduledDetailScreen',
  'ServerDetailScreen',
  'ServerListScreen',
  'SlotDetailScreen',
]);

const hosts = new Map([
  ['Screen', '@repo/kit/primitives/scaffolds/screen'],
  ['SectionRoot', '@/navigation/section-root'],
  ['PluginRoot', '@/navigation/plugin-route'],
]);

function rendersScreen(body: Statement[], name: string): boolean {
  const source = clientScreens.has(name) ? '@repo/client' : hosts.get(name);

  return body.some(
    (item) =>
      item.type === 'ImportDeclaration' &&
      item.source.value === source &&
      item.specifiers.some(
        (spec) =>
          spec.type === 'ImportSpecifier' &&
          spec.local.name === name &&
          spec.imported.type === 'Identifier' &&
          spec.imported.name === name,
      ),
  );
}

function safeRoute(code: string): boolean {
  const { body } = parse(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  }).program;

  const entry = body.find(
    (item) => item.type === 'ExportDefaultDeclaration',
  )?.declaration;

  if (entry?.type !== 'FunctionDeclaration') return false;

  const returns: ReturnStatement[] = [];
  traverseFast(entry.body, (node) => {
    if (node.type === 'ReturnStatement') returns.push(node);
  });

  const root = returns[0]?.argument;

  if (returns.length !== 1 || root?.type !== 'JSXElement') return false;
  const tag = root.openingElement.name;

  return tag.type === 'JSXIdentifier' && rendersScreen(body, tag.name);
}

/*
 * No page content (redirects), dedicated development hosts, or a host that
 * delegates the whole entry, including the header, through a re-export.
 */
const delegated = new Map([
  ['(root)/(frame)/index.tsx', '<Redirect '],
  ['(root)/open/[...link].tsx', '<OpenLinkScreen '],
  ['(root)/(frame)/sessions/[id].tsx', 'SessionRoute as default'],
  ['(root)/screen/[id].tsx', 'PushedScreenRoute as default'],
  ['(root)/sheet/[id].tsx', 'PushedScreenRoute as default'],
  ['(root)/(dev)/storybook.tsx', '<StorybookUIRoot'],
  ['(root)/(dev)/story-stack/[story]/index.tsx', 'StackStoryRoot as default'],
  [
    '(root)/(dev)/story-stack/[story]/[screen].tsx',
    'StackStoryScreen as default',
  ],
]);

const routes = readdirSync(app, { recursive: true, encoding: 'utf8' }).filter(
  (file) =>
    /\.[jt]sx?$/u.test(file) &&
    !/(^|\/)(_layout|\+native-intent|\+html)\./u.test(file),
);

it.each(routes)('%s delegates to a Screen or explicitly opts out', (file) => {
  const code = readFileSync(join(app, file), 'utf8');
  const host = delegated.get(file);

  expect(host ? code.includes(host) : safeRoute(code)).toBe(true);
});

it('rejects an unframed page even if a child is called Screen', () => {
  expect(
    safeRoute(
      'export default function Page(){ return <View><Screen /></View> }',
    ),
  ).toBe(false);
  expect(
    safeRoute('export default function Page(){ return <ForgottenScreen /> }'),
  ).toBe(false);
});

it('rejects an unframed early return before a Screen', () => {
  const code = `
    import { Screen } from '@repo/kit/primitives/scaffolds/screen';
    export default function Page(){ if (loading) return <View />; return <Screen />; }
  `;

  expect(safeRoute(code)).toBe(false);
});
