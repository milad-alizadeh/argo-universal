import type { SessionInfo } from '@repo/contracts';
import { pressTarget } from '@repo/kit/mocks/press-target';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { sessionRows } from '@repo/mocks/app';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { SessionRow } from './session-row';

const onRename = fn();

const onArchive = fn();

const onUnarchive = fn();

const meta = {
  title: 'Tests/Sessions/SessionRow/Menu',
  component: SessionRow,
  args: {
    session: sessionRows.running,
    logo: '',
    onSelect: fn(),
    onRename,
    onArchive,
  },
} satisfies Meta<typeof SessionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

type Layout = 'phone' | 'wide';

const body = within(document.body);

const rowTitle = sessionRows.running.title;

type UserEvent = Parameters<NonNullable<Story['play']>>[0]['userEvent'];

const rightClick = (user: UserEvent, target: Element): Promise<void> =>
  user.pointer({ keys: '[MouseRight]', target: pressTarget(target) });

function atWidth(layout: Layout): () => Promise<void> {
  return async () => {
    onRename.mockClear();
    onArchive.mockClear();
    onUnarchive.mockClear();
    await settleLayout(layout);
  };
}

// A right-click opens Rename, then Archive; Rename asks to rename this Session.
function rightClickRenamesAt(layout: Layout): Story {
  return {
    beforeEach: atWidth(layout),
    play: async ({ canvas, userEvent }) => {
      await rightClick(userEvent, canvas.getByText(rowTitle));
      const menu = within(await body.findByRole('menu'));
      const [first, second] = menu.getAllByRole('menuitem');
      await expect(first).toHaveAccessibleName('Rename');
      await expect(second).toHaveAccessibleName('Archive');
      await userEvent.click(menu.getByRole('menuitem', { name: 'Rename' }));
      await expect(onRename).toHaveBeenCalledWith(
        sessionRows.running.sessionId,
      );
      await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
    },
  };
}

export const RightClickRenamesOnPhone: Story = rightClickRenamesAt('phone');

export const RightClickRenamesWide: Story = rightClickRenamesAt('wide');

// A Session with no Turn running archives from its menu.
export const ArchiveFromTheMenu: Story = {
  args: { session: sessionRows.idle },
  beforeEach: atWidth('wide'),
  play: async ({ canvas, userEvent }) => {
    await rightClick(userEvent, canvas.getByText(sessionRows.idle.title));
    const menu = within(await body.findByRole('menu'));
    await userEvent.click(menu.getByRole('menuitem', { name: 'Archive' }));
    await expect(onArchive).toHaveBeenCalledWith(sessionRows.idle.sessionId);
    await expect(onRename).not.toHaveBeenCalled();
  },
};

// While a Turn runs, or waits on the user's answer, Archive stays in the menu but cannot be chosen; Rename still can.
function archiveRefusedWhile(session: SessionInfo, layout: Layout): Story {
  return {
    args: { session },
    beforeEach: atWidth(layout),
    play: async ({ canvas, userEvent }) => {
      await rightClick(userEvent, canvas.getByText(session.title));
      const menu = within(await body.findByRole('menu'));
      const archive = menu.getByRole('menuitem', { name: 'Archive' });
      await expect(archive).toHaveAttribute('aria-disabled', 'true');
      await userEvent.click(menu.getByRole('menuitem', { name: 'Rename' }));
      await expect(onRename).toHaveBeenCalledWith(session.sessionId);
    },
  };
}

export const ArchiveRefusedWhileRunningOnPhone: Story = archiveRefusedWhile(
  sessionRows.running,
  'phone',
);

export const ArchiveRefusedWhileRunningWide: Story = archiveRefusedWhile(
  sessionRows.running,
  'wide',
);

export const ArchiveRefusedWhileNeedingInputOnPhone: Story =
  archiveRefusedWhile(sessionRows.needsInput, 'phone');

export const ArchiveRefusedWhileNeedingInputWide: Story = archiveRefusedWhile(
  sessionRows.needsInput,
  'wide',
);

// Without Archive, the menu holds Rename alone.
export const RenameAloneWithoutArchive: Story = {
  args: { onArchive: undefined },
  beforeEach: atWidth('wide'),
  play: async ({ canvas, userEvent }) => {
    await rightClick(userEvent, canvas.getByText(rowTitle));
    const menu = within(await body.findByRole('menu'));
    await expect(menu.getAllByRole('menuitem')).toHaveLength(1);
    await expect(menu.queryByRole('separator')).toBeNull();
  },
};

// A double-click renames the Session, as a desktop renames a file.
function doubleClickRenamesAt(layout: Layout): Story {
  return {
    beforeEach: atWidth(layout),
    play: async ({ canvas, userEvent }) => {
      await userEvent.dblClick(pressTarget(canvas.getByText(rowTitle)));
      await expect(onRename).toHaveBeenCalledWith(
        sessionRows.running.sessionId,
      );
    },
  };
}

export const DoubleClickRenamesOnPhone: Story = doubleClickRenamesAt('phone');

export const DoubleClickRenamesWide: Story = doubleClickRenamesAt('wide');

// An archived Session's menu is Unarchive alone. A double-click does not rename it.
function unarchiveFromTheMenuAt(layout: Layout): Story {
  return {
    args: { session: sessionRows.archived, onUnarchive },
    beforeEach: atWidth(layout),
    play: async ({ canvas, userEvent }) => {
      const title = canvas.getByText(sessionRows.archived.title);

      await rightClick(userEvent, title);
      const menu = within(await body.findByRole('menu'));
      await expect(menu.getAllByRole('menuitem')).toHaveLength(1);
      await userEvent.click(menu.getByRole('menuitem', { name: 'Unarchive' }));
      await expect(onUnarchive).toHaveBeenCalledWith(
        sessionRows.archived.sessionId,
      );
      await expect(onRename).not.toHaveBeenCalled();
      await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
      await userEvent.dblClick(pressTarget(title));
      await expect(onRename).not.toHaveBeenCalled();
    },
  };
}

export const UnarchiveFromTheMenuOnPhone: Story =
  unarchiveFromTheMenuAt('phone');

export const UnarchiveFromTheMenuWide: Story = unarchiveFromTheMenuAt('wide');
