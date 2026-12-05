import type { SessionArchiveOutput } from '@repo/contracts';
import { errorToast } from '@repo/kit/error-toast';
import { showToast } from '@repo/kit/primitives/overlays/toast';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTRPC, useTRPCClient, type TRPC } from '#features/connection';
import {
  archivedToast,
  dropSessionListRows,
  resumeSchedulesToast,
} from '#features/sessions';
import type { ArchivePort } from './archive-session-mutations';

function showFailure(title: string, cause: unknown): void {
  const toast = errorToast(title, cause);

  if (toast) showToast({ ...toast, tone: 'danger' });
}

function announce(title: string, undo: () => void): void {
  showToast({ ...archivedToast(undo), title });
}

function offerResume(count: number, resume: () => void): void {
  showToast(resumeSchedulesToast(count, resume));
}

function listCalls(
  queryClient: QueryClient,
  trpc: TRPC,
): Pick<ArchivePort, 'dropRows' | 'refresh'> {
  return {
    dropRows: (ids) =>
      dropSessionListRows(queryClient, trpc.session.list.pathFilter(), ids),
    refresh: () =>
      queryClient.invalidateQueries(trpc.session.list.pathFilter()),
  };
}

async function sendArchive(
  client: ReturnType<typeof useTRPCClient>,
  sessionId: string,
  checkoutApproval?: string,
): Promise<void> {
  const output = await client.session.archive.mutate({
    sessionId,
    checkoutApproval,
  });

  if (output.checkoutConfirmation)
    throw new Error(
      'The Checkout changed. Review the archive confirmation and try again.',
    );
}

type Calls = Pick<ArchivePort, 'archive' | 'unarchive' | 'resume'> & {
  inspect: (
    sessionId: string,
  ) => Promise<SessionArchiveOutput['checkoutConfirmation']>;
};

async function inspectCheckout(
  client: ReturnType<typeof useTRPCClient>,
  sessionId: string,
): Promise<SessionArchiveOutput['checkoutConfirmation']> {
  return (
    await client.session.archive.mutate({ sessionId, inspectCheckout: true })
  ).checkoutConfirmation;
}

function serverCalls(
  client: ReturnType<typeof useTRPCClient>,
  queryClient: QueryClient,
  trpc: TRPC,
): Calls {
  return {
    inspect: (sessionId) => inspectCheckout(client, sessionId),
    archive: (sessionId, checkoutApproval) =>
      sendArchive(client, sessionId, checkoutApproval),
    unarchive: (sessionId) => client.session.unarchive.mutate({ sessionId }),
    resume: async (schedule) => {
      await client.session.manageSchedule.mutate({
        ...schedule,
        action: 'resume',
      });
      void queryClient.invalidateQueries(
        trpc.project.scheduleList.pathFilter(),
      );
      void queryClient.invalidateQueries(
        trpc.session.listSchedules.queryFilter({
          sessionId: schedule.sessionId,
        }),
      );
    },
  };
}

// The Server's archiving and the list's cache as this screen sees them, with the toasts that report them.
export function useArchivePort(): ArchivePort & Calls {
  const client = useTRPCClient();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  return useMemo(
    () => ({
      ...serverCalls(client, queryClient, trpc),
      ...listCalls(queryClient, trpc),
      announce,
      offerResume,
      fail: showFailure,
    }),
    [client, trpc, queryClient],
  );
}
