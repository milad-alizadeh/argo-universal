import type { operations } from '@repo/contracts/operations';
import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import type { z } from 'zod';
import { useResubscribeOnReconnect, useTRPC } from '#features/connection';
import { useResubscribeOnFocus } from './use-resubscribe-on-focus';

type ScheduleList = z.output<
  (typeof operations)['session.listSchedules']['result']
>;

type CreateSchedule = Omit<
  z.input<(typeof operations)['session.schedulePrompt']['params']>,
  'sessionId'
>;

type ScheduleChanges = Omit<
  z.input<(typeof operations)['session.editSchedule']['params']>,
  'sessionId' | 'id'
>;

export interface ScheduleControls {
  items: ScheduleList;
  canCreate: boolean;
  disabled: boolean;
  create: (input: CreateSchedule) => Promise<void>;
  // Changes the saved Schedule in place; what is left out stays as it is.
  edit: (id: string, changes: ScheduleChanges) => Promise<void>;
  setEnd: (id: string, endsAt: number) => Promise<void>;
  manage: (id: string, action: 'pause' | 'resume' | 'delete') => void;
}

// What a Session lists until its Schedules have come: one array, so the list is not new with each render.
const noSchedules: ScheduleList = [];

export function useSchedules(
  sessionId: string,
  shown: boolean,
  canCreate: boolean,
): ScheduleControls {
  const session = useTRPC().session;
  const queryClient = useQueryClient();

  const query = useQuery(
    session.listSchedules.queryOptions({ sessionId }, { enabled: shown }),
  );

  // The Server pushes the list whenever a Schedule of this Session changes, from any Device; it first answers with the list as it is, which also catches up after a reconnect.
  const subscription = useSubscription(
    session.scheduleUpdates.subscriptionOptions(
      { sessionId },
      {
        enabled: shown,
        onData: (list) =>
          queryClient.setQueryData(
            session.listSchedules.queryKey({ sessionId }),
            list,
          ),
      },
    ),
  );

  useResubscribeOnReconnect(subscription);
  useResubscribeOnFocus(subscription);

  const change = useChangeSchedule(sessionId);

  return { items: query.data ?? noSchedules, canCreate, ...change };
}

function useChangeSchedule(
  sessionId: string,
): Omit<ScheduleControls, 'items' | 'canCreate'> {
  const session = useTRPC().session;
  const onSuccess = useListChanged(sessionId);
  const { saving, ...forms } = useSaveSchedule(sessionId);

  // Taken apart so the controls stay the same between renders: a mutation's result is a new object each time, while `mutate` and `mutateAsync` are not.
  const { mutate, mutateAsync, isPending, variables, error } = useMutation(
    session.manageSchedule.mutationOptions({ onSuccess }),
  );

  // The form that sent a new end shows its error itself.
  useErrorToast(scheduleError(variables?.action === 'setEnd' ? null : error));

  return {
    ...forms,
    disabled: isPending || saving,
    setEnd: async (id, endsAt) => {
      await mutateAsync({ sessionId, id, action: 'setEnd', endsAt });
    },
    manage: (id, action): void => mutate({ sessionId, id, action }),
  };
}

// What the Schedule form sends; it shows a failure itself.
function useSaveSchedule(
  sessionId: string,
): Pick<ScheduleControls, 'create' | 'edit'> & { saving: boolean } {
  const session = useTRPC().session;
  const onSuccess = useListChanged(sessionId);

  const { mutateAsync: create, isPending: creating } = useMutation(
    session.schedulePrompt.mutationOptions({ onSuccess }),
  );

  const { mutateAsync: edit, isPending: editing } = useMutation(
    session.editSchedule.mutationOptions({ onSuccess }),
  );

  return {
    saving: creating || editing,
    create: async (input) => {
      await create({ ...input, sessionId });
    },
    edit: async (id, changes) => {
      await edit({ ...changes, sessionId, id });
    },
  };
}

// A change reaches the list through the Server's push; marking the list stale also covers a push missed while the subscription was down.
function useListChanged(sessionId: string): () => Promise<void> {
  const session = useTRPC().session;
  const queryClient = useQueryClient();

  return () =>
    queryClient.invalidateQueries({
      queryKey: session.listSchedules.queryKey({ sessionId }),
    });
}

const scheduleError = (
  error: Pick<Error, 'message'> | null,
): ErrorToast | undefined =>
  error
    ? { title: 'Could not update Schedule', message: error.message }
    : undefined;
