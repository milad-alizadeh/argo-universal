import {
  sessionRowSlotId,
  type SlotContextOf,
  type SlotItems,
} from '@repo/contracts/plugins/wire';
import {
  type DataTag,
  notifyManager,
  type QueryKey,
  queryOptions,
  skipToken,
  type UndefinedInitialDataOptions,
} from '@tanstack/react-query';
import { serverKey } from '../../../lib/product/server-key';
import type { ServerCache } from './page-keys';
import type { SentItems } from './slot-items';

export type RowContext = SlotContextOf<typeof sessionRowSlotId>;

export type RowAnswer = Exclude<SentItems, undefined> | null;

export const rowAnswerPrefix = (serverId: string): QueryKey =>
  serverKey(serverId, sessionRowSlotId);

const rowAnswerKey = (serverId: string, { projectId, sessionId }: RowContext) =>
  [...rowAnswerPrefix(serverId), projectId, sessionId] as const;

type RowAnswerKey = ReturnType<typeof rowAnswerKey>;

type RowAnswerQuery = UndefinedInitialDataOptions<
  RowAnswer,
  Error,
  RowAnswer,
  RowAnswerKey
> & {
  queryKey: DataTag<RowAnswerKey, RowAnswer, Error>;
};

// The subscription alone reads the Server. A row observes its answer in that Server's QueryClient.
export const rowAnswerQuery = (
  serverId: string,
  context: RowContext,
): RowAnswerQuery =>
  queryOptions<RowAnswer, Error, RowAnswer, RowAnswerKey>({
    queryKey: rowAnswerKey(serverId, context),
    queryFn: skipToken,
  });

// An absent key in a reply clears that context; missing replies leave the last answer alone.
export function keepRowAnswers(
  { client, serverId }: ServerCache,
  contexts: readonly RowContext[],
  items: SlotItems,
): void {
  notifyManager.batch(() => {
    for (const context of contexts)
      client.setQueryData<RowAnswer>(
        rowAnswerKey(serverId, context),
        items[context.sessionId] ?? null,
      );
  });
}
