import {
  sessionRowSlotId,
  type SlotContextOf,
  type SlotItems,
} from '@repo/contracts/plugins/wire';
import {
  type DataTag,
  notifyManager,
  type QueryClient,
  queryOptions,
  skipToken,
  type UndefinedInitialDataOptions,
} from '@tanstack/react-query';
import type { SentItems } from './slot-items';

export type RowContext = SlotContextOf<typeof sessionRowSlotId>;

export type RowAnswer = Exclude<SentItems, undefined> | null;

export const rowAnswerPrefix = [sessionRowSlotId] as const;

const rowAnswerKey = ({ projectId, sessionId }: RowContext) =>
  [...rowAnswerPrefix, projectId, sessionId] as const;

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
export const rowAnswerQuery = (context: RowContext): RowAnswerQuery =>
  queryOptions<RowAnswer, Error, RowAnswer, RowAnswerKey>({
    queryKey: rowAnswerKey(context),
    queryFn: skipToken,
  });

// An absent key in a reply clears that context; missing replies leave the last answer alone.
export function keepRowAnswers(
  client: QueryClient,
  contexts: readonly RowContext[],
  items: SlotItems,
): void {
  notifyManager.batch(() => {
    for (const context of contexts)
      client.setQueryData<RowAnswer>(
        rowAnswerKey(context),
        items[context.sessionId] ?? null,
      );
  });
}
