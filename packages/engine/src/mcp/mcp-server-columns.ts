import type {
  CommandMcpServer,
  HttpsMcpServer,
} from '@repo/contracts/operations';
import type { mcpServer } from '@repo/db/schema';

type ServerColumns = typeof mcpServer.$inferSelect;

// A server as it is written: everything but the id and when it was added, which Argo gives it.
export type McpServerWrite =
  | Omit<HttpsMcpServer, 'id' | 'createdAt'>
  | Omit<CommandMcpServer, 'id' | 'createdAt'>;

// The columns both kinds share one table in: the ones this kind does not have are written as nothing.
export const columnsOf = (
  definition: McpServerWrite,
): Pick<ServerColumns, 'name' | 'kind' | 'url' | 'command' | 'args' | 'env'> =>
  definition.kind === 'https'
    ? {
        name: definition.name,
        kind: definition.kind,
        url: definition.url,
        command: null,
        args: [],
        env: [],
      }
    : {
        name: definition.name,
        kind: definition.kind,
        url: null,
        command: definition.command,
        args: definition.args,
        env: definition.env,
      };
