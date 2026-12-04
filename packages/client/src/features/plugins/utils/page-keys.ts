import type {
  PageAddress,
  StaleMark,
} from '@repo/contracts/plugins/page-address';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { serverKey } from '../../../lib/product/server-key';

// A Server's query cache: the client that holds its queries and the id every key of it starts with.
export type ServerCache = { client: QueryClient; serverId: string };

// Which Loader page, and the Project or Session it opened for; the Page state is the App's to keep.
export type PageOpening = Omit<PageAddress, 'pageState'>;

const treeRoot = 'pluginPageTree';

export const loadingTreesKey = (serverId: string): QueryKey =>
  serverKey(serverId, 'plugin-loading-tree');

const pluginKey = (serverId: string, pluginId: string): QueryKey =>
  serverKey(serverId, treeRoot, pluginId);

// One key for an address, as the App draws it and as a stale mark from the Server names it.
export const treeKey = (
  serverId: string,
  { pluginId, path, pageState, projectId, sessionId }: PageAddress,
): QueryKey =>
  serverKey(serverId, treeRoot, pluginId, path, {
    pageState,
    projectId,
    sessionId,
  });

// Every tree of the Server, whatever its Plugin or address.
export const treesKey = (serverId: string): QueryKey =>
  serverKey(serverId, treeRoot);

// Page state is part of the page's address, so a page opened for another Project or Session starts from its defaults.
export const stateKey = (
  serverId: string,
  { pluginId, path, projectId, sessionId }: PageOpening,
): QueryKey =>
  serverKey(serverId, 'pluginPageState', pluginId, path, {
    projectId,
    sessionId,
  });

type TreeFilter = { queryKey: QueryKey; exact?: boolean };

// Each address a stale mark names, exactly, or every address of the Plugin when it names none.
export const staleFilters = (
  serverId: string,
  { pluginId, addresses }: StaleMark,
): TreeFilter[] =>
  addresses
    ? addresses.map((address) => ({
        queryKey: treeKey(serverId, address),
        exact: true,
      }))
    : [{ queryKey: pluginKey(serverId, pluginId) }];
