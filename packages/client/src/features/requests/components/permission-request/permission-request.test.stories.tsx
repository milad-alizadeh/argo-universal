import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout, wideBreakpoint } from '@repo/kit/mocks/story-layout';
import { expect, fn, waitFor, within } from 'storybook/test';
import {
  allow,
  deny,
  responseError,
  submitting,
} from '../../../../../mocks/requests/permission/answer-flows.test.mocks';
import {
  allowOnceLabel,
  meta as permissionTestMeta,
  type Story,
} from '../../../../../mocks/requests/permission/permission-story-context.test.mocks';
import { permissionProps, permissionMocks } from '../request.mocks';
import { longToolCallPermission } from './permission-request-fixtures';

const meta = {
  ...permissionTestMeta,
  title: 'Tests/Requests/PermissionRequest',
};

export default meta;

export const DenyPhone = deny(390);

export const DenyWide = deny(1440);

export const AllowPhone = allow(390);

export const AllowWide = allow(1440);

export const SecondAgentAllowPhone = allow(390, permissionMocks[1]);

export const SecondAgentAllowWide = allow(1440, permissionMocks[1]);

export const SubmittingPhone = submitting(390);

export const SubmittingWide = submitting(1440);

export const ResponseErrorPhone = responseError(390);

export const ResponseErrorWide = responseError(1440);

function conflict(width: number): Story {
  return {
    args: {
      ...permissionProps({ onAnswer: fn() }),
      state: { kind: 'answered', reason: 'Already answered on another device' },
    },
    play: async ({ args }) => {
      const canvas = within(document.body);
      await settleLayout(width);
      await expect(canvas.getByRole('status')).toHaveTextContent(
        'Already answered on another device',
      );
      const allowOnce = canvas.queryByRole('button', { name: allowOnceLabel });
      await (width < wideBreakpoint()
        ? expect(allowOnce).not.toBeInTheDocument()
        : expect(allowOnce).toBeDisabled());
      await expect(args.onAnswer).not.toHaveBeenCalled();
      await expect(canvas.queryByRole('alert')).not.toBeInTheDocument();
    },
  };
}

export const ConflictPhone = conflict(390);

export const ConflictWide = conflict(1440);

export const LongRequestKeepsActionsReachable: Story = {
  args: longToolCallPermission,
  beforeEach: (): Promise<void> => settleLayout('phone'),
  play: async ({ args }) => {
    const dialog = await within(document.body).findByRole('dialog');
    await settleOverlays(dialog);
    const sheet = within(dialog);
    const body = sheet.getByRole('region', { name: args.request.title });
    const allow = sheet.getByRole('button', { name: allowOnceLabel });
    const deny = sheet.getByRole('button', { name: 'Deny' });

    await expect(
      sheet.getByRole('heading', { name: args.request.title }),
    ).toBeVisible();
    await expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);

    const actions = [allow, deny];

    const actionTops = actions.map(
      (button) => button.getBoundingClientRect().top,
    );

    for (const button of actions) {
      const rect = button.getBoundingClientRect();

      await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
      await expect(rect.top).toBeGreaterThanOrEqual(
        body.getBoundingClientRect().bottom,
      );
    }

    body.scrollTop = body.scrollHeight;
    await waitFor(() => expect(body.scrollTop).toBeGreaterThan(0));
    await expect(
      [allow, deny].map((button) => button.getBoundingClientRect().top),
    ).toEqual(actionTops);
  },
};
