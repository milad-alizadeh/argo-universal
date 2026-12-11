import type { Subagent } from '@repo/contracts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import type { StoryObj } from '@storybook/react-native-web-vite';
import { useState, type ReactElement } from 'react';
import { expect, screen, waitFor } from 'storybook/test';
import { runningSubagent } from './subagent-list.mocks';
import { SubagentSheet } from './subagent-sheet';
import sheetMeta from './subagent-sheet.stories';

const meta = { ...sheetMeta, title: 'Tests/Sessions/SubagentSheet' };

export default meta;

type Story = StoryObj<typeof meta>;

const renamed = 'Find every Feed reader again';

/*
 * The Session's side of the sheet: which Subagent's Feed is open, and that Subagent's live props. The
 * Feed's own button stands in for the Agent changing while its Feed is open.
 */
function SessionSheet(props: { openOn?: Subagent }): ReactElement {
  const [selected, select] = useState<Subagent | null>(props.openOn ?? null);
  const [title, setTitle] = useState(runningSubagent.title);
  const subagent = selected && { ...selected, title };

  return (
    <SubagentSheet
      {...sheetMeta.args}
      open
      subagents={[{ ...runningSubagent, title }]}
      onSelect={select}
      feed={
        subagent
          ? {
              subagent,
              onBack: () => select(null),
              content: (
                <Button
                  label="Rename Agent"
                  onPress={() => setTitle(renamed)}
                />
              ),
            }
          : undefined
      }
    />
  );
}

// Opened from a Feed row, the sheet opens on the Agent's Feed: Close, no Back, and the page stays live.
export const OpensOnTheFeed: Story = {
  render: () => <SessionSheet openOn={runningSubagent} />,
  play: async ({ userEvent }) => {
    await settleLayout('phone');
    await expect(
      await screen.findByRole('heading', { name: runningSubagent.title }),
    ).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Rename Agent' }));
    await expect(
      await screen.findByRole('heading', { name: renamed }),
    ).toBeVisible();
  },
};

// Opened from its list, the sheet pushes the Agent's Feed over the list, and Back returns to it.
export const PushesTheFeedOverTheList: Story = {
  render: () => <SessionSheet />,
  play: async ({ userEvent }) => {
    await settleLayout('phone');
    await expect(
      await screen.findByRole('heading', { name: 'Agents' }),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('link', { name: new RegExp(runningSubagent.title) }),
    );
    await expect(
      await screen.findByRole('heading', { name: runningSubagent.title }),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: 'Back to Agents' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Agents' })).toBeVisible(),
    );
  },
};
