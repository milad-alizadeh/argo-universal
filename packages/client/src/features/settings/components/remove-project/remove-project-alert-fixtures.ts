import type { RemoveProjectAlertProps } from './remove-project-alert';

// A story supplies Remove and Cancel; a fixture is the Project asked about and what the Server last said.
type RemoveProjectAlertFixture = Omit<
  RemoveProjectAlertProps,
  'onRemove' | 'onClose'
>;

export const removeConfirm = {
  open: true,
  projectName: 'argo-universal',
} satisfies RemoveProjectAlertFixture;

export const removeRefused = {
  open: true,
  projectName: 'argo-universal',
  error: 'Only an idle Session can be archived',
} satisfies RemoveProjectAlertFixture;
