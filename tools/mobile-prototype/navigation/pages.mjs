/*
 * The Settings pages this prototype opens: the route's name in Expo Router, then the client
 * screen its route file shows. Composer and Agent access, and the lists behind the other rows.
 */
const pages = {
  'composer/index': ['ComposerDetailScreen', 'composer/composer-detail-screen'],
  'agent-access/index': [
    'AgentAccessDetailScreen',
    'agent-access/agent-access-detail-screen',
  ],
  'agents/index': ['AgentListScreen', 'agents/agent-list-screen'],
  'projects/index': ['ProjectListScreen', 'projects/project-list-screen'],
  'servers/index': ['ServerListScreen', 'servers/server-list-screen'],
  'accounts/index': ['AccountListScreen', 'accounts/account-list-screen'],
  'plugins/index': ['PluginListScreen', 'plugins/plugin-list-screen'],
  'conversation/index': [
    'ConversationDetailScreen',
    'conversation/conversation-detail-screen',
  ],
  connection: ['ConnectionDetailScreen', 'connection/connection-detail-screen'],
};

/** Each route's path, as its file names it. */
export const pagePaths = Object.fromEntries(
  Object.keys(pages).map((name) => [
    name,
    '/settings/' + name.replace('/index', ''),
  ]),
);

/** The screens as `@repo/client` exports them, each loaded when its route opens. */
export function pageScreens(load, client) {
  const screens = {};

  for (const [name, file] of Object.values(pages))
    Object.defineProperty(screens, name, {
      enumerable: true,
      get: () => load(client + '/screens/settings/' + file)[name],
    });

  return screens;
}
