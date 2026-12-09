import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout, wideBreakpoint } from '@repo/kit/mocks/story-layout';
import { expect, fn, waitFor, within } from 'storybook/test';
import {
  allow,
  deny,
  responseError,
  submitting,
} from '../../../../../mocks/requests/permission/answer-flows.test.mocks';
import { PermissionPreview } from '../../../../../mocks/requests/permission/permission-gallery';
import {
  allowOnceLabel,
  meta as permissionTestMeta,
  type Story,
} from '../../../../../mocks/requests/permission/permission-story-context.test.mocks';
import { permissionProps, permissionMocks } from '../request.mocks';
import {
  longToolCallPermission,
  shellScriptPermission,
} from './permission-request-fixtures';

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

const laterCommandLine = 'cd "$HOME/Developer/argo/apps/universal-app"';

const insideWindow = async (element: HTMLElement): Promise<void> => {
  const rect = element.getBoundingClientRect();

  await expect(rect.height).toBeGreaterThan(0);
  await expect(rect.top).toBeGreaterThanOrEqual(0);
  await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
};

// A multi-line command stays one line in the title and scrolls in the Shell block, with the answers left in the window.
function shellScriptStaysReachable(width: number): Story {
  return {
    args: shellScriptPermission,
    render: (args) => <PermissionPreview {...args} />,
    beforeEach: (): Promise<void> => settleLayout(width),
    play: async () => {
      const page = within(document.body);

      if (width < wideBreakpoint()) {
        const dialog = await page.findByRole('dialog');
        await settleOverlays(dialog);
      }

      const canvas =
        width < wideBreakpoint() ? within(page.getByRole('dialog')) : page;
      const heading = canvas.getByRole('heading', {
        name: /set -euo pipefail/,
      });
      const command = canvas.getByTestId('code-scroll');
      const allow = canvas.getByRole('button', { name: 'Allow', exact: true });
      const reject = canvas.getByRole('button', {
        name: 'Reject',
        exact: true,
      });

      await expect(heading).not.toHaveTextContent(laterCommandLine);
      await insideWindow(heading);
      await insideWindow(allow);
      await insideWindow(reject);
      await expect(command.scrollHeight).toBeGreaterThan(command.clientHeight);
      await expect(canvas.getByTestId('code-text')).toHaveTextContent(
        laterCommandLine,
      );

      const actionTops = [allow, reject].map(
        (button) => button.getBoundingClientRect().top,
      );

      command.scrollTop = command.scrollHeight;
      await waitFor(() => expect(command.scrollTop).toBeGreaterThan(0));
      await expect(
        [allow, reject].map((button) => button.getBoundingClientRect().top),
      ).toEqual(actionTops);
    },
  };
}

export const ShellScriptPhone = shellScriptStaysReachable(390);

export const ShellScriptWide = shellScriptStaysReachable(1440);

export const LongRequestKeepsActionsReachable: Story = {
  args: longToolCallPermission,
  beforeEach: (): Promise<void> => settleLayout('phone'),
  play: async ({ args }) => {
    const dialog = await within(document.body).findByRole('dialog');
    await settleOverlays(dialog);
    const sheet = within(dialog);
    const command = sheet.getByTestId('code-scroll');
    const allow = sheet.getByRole('button', { name: allowOnceLabel });
    const deny = sheet.getByRole('button', { name: 'Deny' });

    await expect(
      sheet.getByRole('heading', { name: args.request.title }),
    ).toBeVisible();
    await expect(command.scrollHeight).toBeGreaterThan(command.clientHeight);

    const actionTops = [allow, deny].map(
      (button) => button.getBoundingClientRect().top,
    );

    for (const button of [allow, deny]) {
      const rect = button.getBoundingClientRect();

      await expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
      await expect(rect.top).toBeGreaterThanOrEqual(
        command.getBoundingClientRect().bottom,
      );
    }

    command.scrollTop = command.scrollHeight;
    await waitFor(() => expect(command.scrollTop).toBeGreaterThan(0));
    await expect(
      [allow, deny].map((button) => button.getBoundingClientRect().top),
    ).toEqual(actionTops);
  },
};
