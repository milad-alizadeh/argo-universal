import type { ShellTerminal } from '@repo/contracts';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { withStack } from '@repo/kit/story-stack';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import {
  partiallyReadyGroup,
  workbenchRuns,
} from '../../../../mocks/run-configurations';
import { titleTrigger } from '../../../../mocks/session-view/session-view-story.test.mocks';
import { FramedSessionPreview } from './session-detail-view-framed.mocks';
import { idleSession } from './session-detail-view.mocks';
import { openWorkbench } from './session-workbench-sheet.test.mocks';

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

type User = Parameters<NonNullable<Story['play']>>[0]['userEvent'];

const stopRun = fn<(name: string) => void>();

type Props = {
  closed: (id: string) => void;
  draft?: () => void;
};

function ShellPreview({ closed, draft }: Props): ReactElement {
  const [shells, setShells] = useState<ShellTerminal[]>([]);

  return (
    <FramedSessionPreview
      state="open"
      {...idleSession}
      header={{
        ...idleSession.header,
        changes: {
          summary: { files: 4, additions: 16, deletions: 2 },
          open: false,
          onOpenChange: () => {},
        },
      }}
      runs={{
        runs: draft ? [] : workbenchRuns,
        shells,
        draft: draft && { pending: false, onPress: draft },
        defaultGroup: draft
          ? undefined
          : {
              status: partiallyReadyGroup,
              onStart: fn(),
              onStop: fn(),
            },
        onStart: fn(),
        onStop: stopRun,
        onRestart: fn(),
        renderTerminal: () => null,
        renderShell: () => null,
        openShell: (opened: (shell: ShellTerminal) => void): void => {
          const number = shells.length + 1;

          const shell = {
            id: `shell-${number}`,
            name: `Shell ${number}`,
            cwd: '/repo/worktree',
          };

          setShells((current) => [...current, shell]);

          opened(shell);
        },
        closeShell: (id: string): void => {
          closed(id);

          setShells((current) => current.filter((shell) => shell.id !== id));
        },
      }}
    />
  );
}

const meta = {
  title: 'Tests/Screens/Sessions/Session/WorkbenchShells',
  parameters: { screenPreview: true },
  render: ShellPreview,
  beforeEach: (): Promise<void> => settleLayout(2560),
  args: { closed: fn() },
} satisfies Meta<Props>;

export default meta;

type Story = StoryObj<typeof meta>;

const newTerminal = 'New Terminal';

const terminalIcon = 'Terminal';

const hideTerminal = 'Hide Terminal';

const showTerminal = 'Show Terminal';

// With no Terminal open the header's icon offers the Session's Terminals, and New Terminal after them.
async function openNewTerminalFromHeader(
  canvas: Canvas,
  userEvent: User,
): Promise<void> {
  const icon = await canvas.findByRole('button', { name: terminalIcon });

  await settleOverlays(icon);
  await userEvent.click(icon);

  const item = await within(document.body).findByRole('menuitem', {
    name: 'New Terminal',
  });

  await settleOverlays(item);
  await userEvent.click(item);
}

const firstShell = 'Shell 1';

type PhoneContext = Parameters<NonNullable<Story['play']>>[0];

// A phone opens a new Terminal from the Workbench sheet's Runs page; its header has no Terminal menu.
async function openNewPhoneTerminal(context: PhoneContext): Promise<void> {
  const sheet = await openWorkbench(context);
  const row = sheet.getByRole('link', { name: /^Manage Runs/ });

  await settleOverlays(row);
  await context.userEvent.click(row);
  await context.userEvent.click(
    await sheet.findByRole('button', { name: newTerminal }),
  );
}

const reopenFirstShell = 'Open Shell 1';

export const OpensFromHeaderAndInspectorAndClosesEachShellIndependently: Story =
  {
    play: async ({ args, canvas, userEvent }) => {
      await openNewTerminalFromHeader(canvas, userEvent);
      await waitFor(() =>
        expect(
          canvas.getByRole('tabpanel', { name: firstShell }),
        ).toBeVisible(),
      );

      // The icon hides the Terminal view and leaves the shell running.
      await userEvent.click(canvas.getByRole('button', { name: hideTerminal }));
      await expect(args.closed).not.toHaveBeenCalled();
      await expect(
        canvas.queryByRole('tabpanel', { name: firstShell }),
      ).toBeNull();
      await userEvent.click(
        canvas.getByRole('button', { name: reopenFirstShell }),
      );
      await waitFor(() =>
        expect(
          canvas.getByRole('tabpanel', { name: firstShell }),
        ).toBeVisible(),
      );

      // The title in the title bar opens the Session's menu.
      await userEvent.click(await titleTrigger(canvas));
      const menu = within(document.body);
      const rename = await menu.findByRole('menuitem', { name: 'Rename' });
      await settleOverlays(rename);
      await expect(rename).toBeVisible();
      await expect(
        menu.queryByRole('menuitem', { name: newTerminal }),
      ).toBeNull();
      await expect(
        menu.queryByRole('menuitem', { name: /^Changed files/ }),
      ).toBeNull();
      await userEvent.keyboard('{Escape}');

      const add = await canvas.findByRole('button', {
        name: 'Add Terminal tab',
      });

      await settleOverlays(add);
      await userEvent.click(add);
      await waitFor(() =>
        expect(canvas.getByRole('tabpanel', { name: 'Shell 2' })).toBeVisible(),
      );
      await expect(canvas.getByRole('tab', { name: firstShell })).toBeVisible();

      await userEvent.click(
        canvas.getByRole('button', { name: 'Close Shell 2' }),
      );
      await expect(args.closed).toHaveBeenCalledTimes(1);
      await expect(args.closed).toHaveBeenCalledWith('shell-2');
      await expect(canvas.getByRole('tab', { name: firstShell })).toBeVisible();
      await expect(
        canvas.getByRole('button', { name: 'Stop dev group' }),
      ).toBeVisible();
    },
  };

export const ClosesDesktopShellFromTheHeader: Story = {
  args: { closed: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await openNewTerminalFromHeader(canvas, userEvent);

    const terminal = within(
      await canvas.findByRole('tabpanel', { name: firstShell }),
    );

    await userEvent.click(
      await terminal.findByRole('button', { name: /^Close$/ }),
    );
    await expect(args.closed).toHaveBeenCalledOnce();
    await expect(args.closed).toHaveBeenCalledWith('shell-1');
    await expect(
      canvas.queryByRole('button', { name: reopenFirstShell }),
    ).toBeNull();
  },
};

export const ClosingARunTabNeverStopsItOrClosesAShell: Story = {
  play: async ({ args, canvas, userEvent }) => {
    stopRun.mockClear();

    const icon = await canvas.findByRole('button', { name: terminalIcon });

    await settleOverlays(icon);
    await userEvent.click(icon);

    const run = await within(document.body).findByRole('menuitem', {
      name: 'web',
    });

    await settleOverlays(run);
    await userEvent.click(run);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Close web' }),
    );
    await expect(args.closed).not.toHaveBeenCalled();
    await expect(stopRun).not.toHaveBeenCalled();
  },
};

export const ShowsTheLastTerminalFromTheHeader: Story = {
  play: async ({ canvas, userEvent }) => {
    await openNewTerminalFromHeader(canvas, userEvent);
    await userEvent.click(
      await canvas.findByRole('button', { name: hideTerminal }),
    );
    await userEvent.click(
      await canvas.findByRole('button', { name: showTerminal }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('tabpanel', { name: firstShell })).toBeVisible(),
    );
    await expect(
      canvas.getByRole('button', { name: hideTerminal }),
    ).toHaveAttribute('aria-pressed', 'true');
  },
};

const phone = {
  decorators: [withStack()],
  beforeEach: (): Promise<void> => settleLayout('phone'),
} satisfies Partial<Story>;

export const OpensFullScreenFromThePhoneRunsSheet: Story = {
  ...phone,
  args: { closed: fn() },
  play: async (context) => {
    const sheet = await openWorkbench(context);
    const row = sheet.getByRole('link', { name: /^Manage Runs/ });

    await settleOverlays(row);
    await context.userEvent.click(row);
    await expect(await sheet.findByText(newTerminal)).toBeVisible();
    await context.userEvent.click(
      await sheet.findByRole('button', { name: newTerminal }),
    );

    // The Terminal takes the Feed's place, and the sheet leaves it in view.
    const picker = await context.canvas.findByRole('button', {
      name: new RegExp(firstShell),
    });

    await expect(picker).toBeVisible();
    await expect(
      screen.queryByRole('dialog', { name: 'Workbench' }),
    ).toBeNull();
    await expect(context.args.closed).not.toHaveBeenCalled();

    await context.userEvent.click(
      context.canvas.getByRole('button', { name: /^Close$/ }),
    );
    await expect(context.args.closed).toHaveBeenCalledWith('shell-1');
    await expect(
      context.canvas.queryByRole('button', { name: new RegExp(firstShell) }),
    ).toBeNull();

    // The Runs list and group stay as they were.
    const again = await openWorkbench(context);
    const manage = again.getByRole('link', { name: /^Manage Runs/ });

    await settleOverlays(manage);
    await context.userEvent.click(manage);
    await expect(
      await again.findByRole('button', { name: 'Stop dev group' }),
    ).toBeVisible();
    await expect(
      again.getByRole('button', { name: /^Open web Terminal,/ }),
    ).toBeVisible();
  },
};

export const ReopensAHiddenPhoneShellFromItsRow: Story = {
  ...phone,
  play: async (context) => {
    await openNewPhoneTerminal(context);
    await context.userEvent.click(
      await context.canvas.findByRole('button', { name: hideTerminal }),
    );
    await expect(context.args.closed).not.toHaveBeenCalled();

    const sheet = await openWorkbench(context);
    const manage = sheet.getByRole('link', { name: /^Manage Runs/ });

    await settleOverlays(manage);
    await context.userEvent.click(manage);

    const row = await sheet.findByRole('button', { name: reopenFirstShell });

    await settleOverlays(row);
    await context.userEvent.click(row);
    await expect(
      await context.canvas.findByRole('button', {
        name: new RegExp(firstShell),
      }),
    ).toBeVisible();
  },
};

// The header offers no Terminal menu on a phone, only Hide Terminal while one is shown.
export const HidesThePhoneTerminalFromTheHeader: Story = {
  ...phone,
  play: async (context) => {
    const { canvas } = context;

    await expect(
      await canvas.findByRole('button', { name: 'Workbench' }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: terminalIcon }),
    ).toBeNull();
    await openNewPhoneTerminal(context);
    await expect(
      await canvas.findByRole('button', { name: new RegExp(firstShell) }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: hideTerminal }),
    ).toBeVisible();
  },
};

export const SwitchesTerminalsFromThePhonePicker: Story = {
  ...phone,
  play: async (context) => {
    const { canvas, userEvent } = context;

    await openNewPhoneTerminal(context);

    const picker = await canvas.findByRole('button', {
      name: new RegExp(firstShell),
    });

    await settleOverlays(picker);
    await userEvent.click(picker);

    const run = await within(document.body).findByRole('menuitemradio', {
      name: 'web',
    });

    await settleOverlays(run);
    await userEvent.click(run);
    await expect(
      await canvas.findByRole('button', { name: /^Terminal, web/ }),
    ).toBeVisible();

    // Hiding the Terminal leaves the Run running and the shell open.
    await userEvent.click(canvas.getByRole('button', { name: hideTerminal }));
    await expect(
      canvas.queryByRole('button', { name: /^Terminal, / }),
    ).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: showTerminal }),
    ).toBeNull();
  },
};

const createRunFile = 'Create .argo/run.json';

export const OffersRunSetupInTheWorkbench: Story = {
  args: { draft: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole('button', { name: createRunFile }),
    );
    await expect(args.draft).toHaveBeenCalledOnce();
  },
};

export const OffersRunSetupInThePhoneWorkbench: Story = {
  ...phone,
  args: { draft: fn() },
  play: async (context) => {
    const sheet = await openWorkbench(context);
    const setup = await sheet.findByRole('button', { name: createRunFile });

    await expect(sheet.queryByRole('link', { name: 'Manage Runs' })).toBeNull();
    await settleOverlays(setup);
    await context.userEvent.click(setup);
    await expect(context.args.draft).toHaveBeenCalledOnce();
  },
};
