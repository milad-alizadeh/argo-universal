import {
  type UseMutationResult,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { type ClientError, useTRPC } from '#features/connection';
import type { RemoveProjectAlertProps } from '../components/remove-project/remove-project-alert';

// The Project an alert asks about.
export interface RemovableProject {
  id: string;
  name: string;
}

export interface RemoveProject {
  // Opens the alert for a Project; it keeps one identity, so the rows it reaches stay memoised.
  onRemove: (project: RemovableProject) => void;
  alert: RemoveProjectAlertProps;
}

type Asked = { project: RemovableProject; open: boolean };

/*
 * The alert before a Project goes, and `project.remove`. Remove closes the alert while the Server archives the
 * Project's Sessions; success refreshes the Projects and Sessions and tells `onRemoved`, and a refusal opens the
 * alert again saying why.
 */
export function useRemoveProject(
  onRemoved?: (projectId: string) => void,
): RemoveProject {
  const [asked, setAsked] = useState<Asked>();
  const remove = useRemoveMutation(setAsked, onRemoved);
  const { reset } = remove;

  const onRemove = useCallback(
    (project: RemovableProject) => {
      reset();
      setAsked({ project, open: true });
    },
    [reset],
  );

  return {
    onRemove,
    alert: {
      open: asked?.open ?? false,
      projectName: asked?.project.name ?? '',
      error: remove.error?.message,
      onRemove: () => {
        if (!asked) return;
        setAsked({ ...asked, open: false });
        remove.mutate({ projectId: asked.project.id });
      },
      onClose: () => asked && setAsked({ ...asked, open: false }),
    },
  };
}

type RemoveMutation = UseMutationResult<
  Record<string, never>,
  ClientError,
  { projectId: string }
>;

function useRemoveMutation(
  setAsked: (update: (asked: Asked | undefined) => Asked | undefined) => void,
  onRemoved?: (projectId: string) => void,
): RemoveMutation {
  const trpc = useTRPC();
  const cache = useQueryClient();

  return useMutation(
    trpc.project.remove.mutationOptions({
      onSuccess: (_answer, { projectId }) => {
        void cache.invalidateQueries(trpc.project.list.queryFilter());
        void cache.invalidateQueries(trpc.session.list.pathFilter());
        onRemoved?.(projectId);
      },
      onError: () => setAsked((asked) => asked && { ...asked, open: true }),
    }),
  );
}
